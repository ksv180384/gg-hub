<?php

namespace Domains\ConstantParty\Actions;

use Domains\Character\Actions\CreateCharacterAction;
use Domains\Character\Actions\ReplaceShadowCharacterAction;
use Domains\Character\Models\Character;
use Domains\ConstantParty\Models\ConstantParty;
use Domains\ConstantParty\Models\ConstantPartyMember;
use Domains\ConstantParty\Models\ConstantPartyStorageLog;
use Domains\Game\Models\Server;
use Domains\Notification\Models\Notification;
use Domains\User\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use stdClass;

final class PartyShadowClaimAction
{
    public function __construct(
        private RecordConstantPartyMembershipLogAction $log,
        private CreateCharacterAction $createCharacter,
        private ReplaceShadowCharacterAction $replaceCharacter,
        private CompletePartyShadowMembershipAction $completeMembership,
    ) {}

    public function ensureLeader(ConstantParty $party, User $user): void
    {
        abort_unless($party->leader()->where('user_id', $user->id)->exists(), 403);
    }

    public function create(ConstantParty $party, User $user, array $data): ConstantPartyMember
    {
        return DB::transaction(function () use ($party, $user, $data) {
            $party = ConstantParty::query()->lockForUpdate()->findOrFail($party->id);
            $this->ensureLeader($party, $user);
            Server::lockForCharacterWrite([$party->server_id]);
            $duplicate = Character::query()->matchingName($data['name'])
                ->whereHas('constantPartyMemberships', fn ($query) => $query->where('constant_party_id', $party->id))
                ->exists();
            abort_if($duplicate, 422, 'В составе КП уже есть персонаж с таким ником.');

            $shadow = Character::create($party->only(['game_id', 'localization_id', 'server_id']) + [
                'name' => trim($data['name']),
                'shadow_party_id' => $party->id,
            ]);
            $shadow->gameClasses()->sync($data['game_class_ids'] ?? []);

            $member = $party->members()->create([
                'character_id' => $shadow->id,
                'role' => ConstantPartyMember::ROLE_MEMBER,
                'can_manage_storage' => false,
                'joined_at' => now(),
            ]);
            ($this->log)($party, ConstantPartyStorageLog::ACTION_MEMBER_JOINED, $party->leader_character_id, $shadow->id, ['source' => 'shadow_created']);

            return $member->load('character.gameClasses');
        }, 3);
    }

    public function issue(ConstantParty $party, int $id, User $leader, array $data): array
    {
        return DB::transaction(function () use ($party, $id, $leader, $data) {
            $party = ConstantParty::query()->lockForUpdate()->findOrFail($party->id);
            $this->ensureLeader($party, $leader);
            $shadow = $this->activeShadow($party, $id);
            $target = null;
            if (isset($data['character_id'])) {
                $target = Character::query()->whereNotNull('user_id')->where('server_id', $party->server_id)
                    ->lockForUpdate()->findOrFail($data['character_id']);
            }
            $existing = $target?->constantPartyMemberships()->where('constant_party_id', $party->id)->lockForUpdate()->first();
            abort_if((int) $existing?->id !== (int) ($data['merge_member_id'] ?? null), 409, 'Состав изменился. Проверьте обе карточки перед объединением.');

            $token = bin2hex(random_bytes(32));
            $expires = now()->addDay();
            DB::table('constant_party_claim_links')->updateOrInsert(['character_id' => $id], [
                'constant_party_id' => $party->id,
                'issued_by' => $leader->id,
                'requested_character_id' => $target?->id,
                'merge_member_id' => $existing?->id,
                'token_hash' => hash('sha256', $token),
                'expires_at' => $expires,
            ]);
            $path = "/claim-party-character/{$id}#{$token}";
            if ($target) {
                Notification::create([
                    'user_id' => $target->user_id,
                    'message' => "Лидер КП «{$party->name}» предлагает связать карточку «{$shadow->name}» с вашим персонажем «{$target->name}».",
                    'link' => $path,
                ]);
            }

            return ['path' => $target ? null : $path, 'expires_at' => $expires->toIso8601String()];
        }, 3);
    }

    public function revoke(ConstantParty $party, int $id, User $user): void
    {
        DB::transaction(function () use ($party, $id, $user) {
            $party = ConstantParty::query()->lockForUpdate()->findOrFail($party->id);
            $this->ensureLeader($party, $user);
            $this->activeShadow($party, $id);
            DB::table('constant_party_claim_links')->where('character_id', $id)->whereNull('claimed_at')->delete();
        });
    }

    /** The caller holds the character lock while removing or dissolving the owning party. */
    public function releaseOwnership(ConstantParty $party, Character $shadow): void
    {
        if ($shadow->user_id !== null || $shadow->shadow_party_id !== $party->id || $shadow->shadow_archived_at !== null) {
            return;
        }

        $nextPartyId = $shadow->constantPartyMemberships()->where('constant_party_id', '!=', $party->id)
            ->orderBy('id')->lockForUpdate()->value('constant_party_id');
        $shadow->update($nextPartyId ? ['shadow_party_id' => $nextPartyId] : ['shadow_archived_at' => now()]);
        DB::table('constant_party_claim_links')->where('character_id', $shadow->id)->delete();
    }

    private function activeShadow(ConstantParty $party, int $id): Character
    {
        return Character::query()->where('shadow_party_id', $party->id)->whereNull('user_id')
            ->whereNull('shadow_archived_at')->where('server_id', $party->server_id)
            ->whereHas('constantPartyMemberships', fn ($query) => $query->where('constant_party_id', $party->id))
            ->lockForUpdate()->findOrFail($id);
    }

    private function openLink(int $id, string $token): stdClass
    {
        $link = DB::table('constant_party_claim_links')->where('character_id', $id)
            ->where('token_hash', hash('sha256', $token))->first();
        abort_unless($link && Carbon::parse($link->expires_at)->isFuture(), 410, 'Ссылка отозвана или истекла. Попросите лидера КП выдать новую.');

        return $link;
    }

    public function resolve(int $id, string $token, ?User $user, ?string $version = null): array
    {
        $partyId = $this->openLink($id, $token)->constant_party_id;

        return DB::transaction(function () use ($partyId, $id, $token, $user, $version) {
            $party = ConstantParty::query()->lockForUpdate()->findOrFail($partyId);
            $link = $this->openLink($id, $token);
            if ($link->claimed_at) {
                abort_unless($user && (int) $link->claimed_by === $user->id, 410, 'Привязка завершена.');

                return ['party_id' => $party->id, 'completed' => true];
            }
            $leader = $party->leader?->user;
            abort_unless($leader && $leader->id === (int) $link->issued_by && ! $leader->isBanned(),
                410, 'Попросите действующего лидера КП выдать новую ссылку.');
            $shadow = $this->activeShadow($party, $id);
            $info = [
                'party_id' => $party->id,
                'party' => $party->name,
                'name' => $shadow->name,
                'server' => $party->server->name,
                'expires_at' => Carbon::parse($link->expires_at)->toIso8601String(),
            ];
            if (! $user) {
                return $info;
            }

            User::query()->whereKey($user->id)->lockForUpdate()->firstOrFail();
            Server::lockForCharacterWrite([$party->server_id]);
            $targets = Character::query()->where('server_id', $party->server_id)->whereNotNull('user_id')->lockForUpdate();
            $target = $link->requested_character_id
                ? $targets->findOrFail($link->requested_character_id)
                : $targets->whereRaw('owned_name = LOWER(TRIM(?))', [$shadow->name])->first();
            abort_if($target && $target->user_id !== $user->id, 403, 'Эта привязка доступна только владельцу персонажа.');
            $existing = $target?->constantPartyMemberships()->where('constant_party_id', $party->id)->lockForUpdate()->first();
            abort_if((int) $link->merge_member_id !== (int) $existing?->id, 409, 'Попросите лидера проверить состав и отправить персональный запрос.');
            $parties = $shadow->rosterParties()->orderBy('constant_parties.id')->get(['constant_parties.id', 'name'])
                ->map->only(['id', 'name'])->all();
            $expected = hash('sha256', json_encode([$id, $shadow->name, $target?->id, $target?->name, $existing?->id, $existing?->role, $party->server_id, $parties], JSON_THROW_ON_ERROR));
            if ($version === null) {
                return $info + ['target_name' => $target?->name, 'in_party' => (bool) $existing, 'parties' => $parties, 'version' => $expected];
            }
            abort_unless(hash_equals($expected, $version), 409, 'Данные изменились. Обновите карточку и подтвердите привязку.');
            if (! $target) {
                $target = ($this->createCharacter)($user, $shadow->only('game_id', 'localization_id', 'server_id', 'name', 'use_profile_avatar') + [
                    'game_class_ids' => $shadow->gameClasses()->pluck('game_classes.id')->all(),
                ]);
            }
            DB::table('constant_party_claim_links')->where('character_id', $id)
                ->update(['claimed_by' => $user->id, 'claimed_at' => now(), 'requested_character_id' => $target->id]);
            ($this->completeMembership)($shadow, $target, $link->issued_by);
            ($this->replaceCharacter)($shadow, $target);

            return ['party_id' => $party->id, 'completed' => true];
        }, 3);
    }
}
