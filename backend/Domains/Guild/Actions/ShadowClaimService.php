<?php

namespace Domains\Guild\Actions;

use App\Actions\GuildActivity\RecordGuildActivityAction;
use App\Actions\Notification\CreateGuildApplicationApprovedNotificationAction;
use App\Http\Requests\Character\StoreCharacterRequest;
use Domains\Character\Actions\CreateCharacterAction;
use Domains\Character\Actions\ReplaceShadowCharacterAction;
use Domains\Character\Models\Character;
use Domains\ConstantParty\Actions\CompletePartyShadowMembershipAction;
use Domains\Game\Models\Server;
use Domains\Guild\Models\Guild;
use Domains\Guild\Models\GuildApplication;
use Domains\GuildDkp\Actions\GetGuildUserDkpBalanceAction;
use Domains\User\Models\User;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use stdClass;

class ShadowClaimService
{
    public function __construct(
        private ShadowClaimLinkAction $links,
        private MergeShadowGuildCharacterAction $merge,
        private CompletePartyShadowMembershipAction $completePartyMembership,
        private ReplaceShadowCharacterAction $replaceCharacter,
        private GetGuildUserDkpBalanceAction $balance,
        private RecordGuildActivityAction $activity,
        private CreateCharacterAction $createCharacter,
        private GetUserGuildPermissionSlugsAction $permissions,
        private CreateGuildApplicationApprovedNotificationAction $notifyApproval,
    ) {}

    public function preview(int $id, string $token, ?User $user): array
    {
        [$link, $guild, $shadow] = $this->open($id, $token);
        $info = [
            'name' => $shadow->name,
            'guild' => $guild->name,
            'server' => $shadow->server->name,
            'game' => $shadow->game->name,
            'localization' => $shadow->localization->name,
            'expires_at' => Carbon::parse($link->expires_at)->toIso8601String(),
            'personal' => $link->requested_character_id !== null,
        ];
        if (! $user) {
            return $info;
        }
        $target = $this->claimTarget($link, $guild, $shadow, $user);
        $blocked = $this->blockedReason($user, $guild, $target);
        if ($blocked) {
            return $info + ['blocked' => $blocked];
        }

        $review = $this->links->review($guild, $shadow, $target);
        $profile = $this->fields($shadow, $user->id);
        $summary = $this->summary($guild, $shadow);

        return $info + [
            'version' => $this->version($shadow, $target, $review, $summary),
            'summary' => $summary,
            'existing_character' => $target ? [
                'id' => $target->id,
                'name' => $target->name,
                'classes' => $target->gameClasses->map(fn ($class) => $class->name_ru ?: $class->name)->values(),
                'dkp' => $guild->dkp_enabled ? ($this->balance)($guild, $user->id) : null,
            ] : null,
            'profile' => $profile,
            'classes' => $shadow->game->gameClasses()->orderBy('name')->get(['id', 'name', 'name_ru']),
            'max_classes' => $shadow->game->max_classes_per_character,
            'blocked' => $this->requiresReview($link, $review)
                ? 'История изменилась. Попросите офицера проверить совпадения и выдать новую ссылку.'
                : null,
        ];
    }

    public function saveDraft(int $id, User $user, array $data): void
    {
        DB::transaction(function () use ($id, $user, $data) {
            $this->lockGuild($id, $data['token']);
            [$link, $guild, $shadow] = $this->open($id, $data['token'], true);
            $target = $this->claimTarget($link, $guild, $shadow, $user, true);
            $this->checkSelection($guild, $shadow, $target, $user, $data['version']);
            abort_if($target, 409, 'У вас уже есть этот персонаж. Обновите страницу для объединения.');
            $fields = $this->fields($shadow, $user->id, $data);
            $this->validateProfile($shadow, $fields, false);
            DB::table('guild_shadow_claim_drafts')->updateOrInsert([
                'user_id' => $user->id,
                'character_id' => $id,
            ], ['fields' => json_encode($fields, JSON_THROW_ON_ERROR)]);
        }, 3);
    }

    public function confirm(int $id, User $user, array $data): array
    {
        return DB::transaction(function () use ($id, $user, $data) {
            $this->lockGuild($id, $data['token']);
            User::query()->whereKey($user->id)->lockForUpdate()->firstOrFail();
            $previous = DB::table('guild_shadow_claims')->where('character_id', $id)
                ->where('user_id', $user->id)->lockForUpdate()->first();
            if ($previous) {
                abort_unless($previous->source === 'link' && $previous->operation_id === $data['operation_id'],
                    410, 'Привязка уже завершена.');

                return ['character_id' => $previous->target_character_id, 'guild_id' => $previous->guild_id];
            }

            [$link, $guild, $shadow] = $this->open($id, $data['token'], true);
            $issuer = User::find($link->issued_by);
            abort_if(! $issuer || $issuer->isBanned() || ! ($this->permissions)($issuer, $guild)->contains('link-shadow-members'),
                410, 'Офицер больше не может подтвердить привязку. Попросите новую ссылку.');
            $server = Server::query()->lockForUpdate()->findOrFail($shadow->server_id);
            abort_if($server->is_merging || ! $server->is_active, 409, 'Сервер временно недоступен для привязки.');
            $target = $this->claimTarget($link, $guild, $shadow, $user, true);
            $review = $this->checkSelection($guild, $shadow, $target, $user, $data['version']);
            abort_if($this->requiresReview($link, $review), 409, 'Изменились совпадения. Попросите офицера выдать новую ссылку.');

            if (! $target) {
                $fields = $this->fields($shadow, $user->id, $data);
                $this->validateProfile($shadow, $fields, true);
                $target = ($this->createCharacter)($user, $shadow->only('game_id', 'localization_id', 'server_id') + $fields);
            }
            $choices = json_decode($link->resolutions, true, flags: JSON_THROW_ON_ERROR);
            ($this->merge)($guild, $shadow, $target, $choices);

            $this->finishApplications($guild, $shadow, $target, $link->issued_by, $user->id);
            $this->complete($guild, $shadow, $target, $link->issued_by, $user->id, 'link', $data['operation_id']);

            return ['character_id' => $target->id, 'guild_id' => $guild->id];
        }, 3);
    }

    public function complete(Guild $guild, Character $shadow, Character $target, int $officerId, int $userId, string $source, ?string $operationId = null): void
    {
        ($this->completePartyMembership)($shadow, $target, $officerId);
        DB::table('guild_shadow_claims')->insert([
            'character_id' => $shadow->id,
            'guild_id' => $guild->id,
            'target_character_id' => $target->id,
            'user_id' => $userId,
            'officer_id' => $officerId,
            'source' => $source,
            'operation_id' => $operationId,
            'claimed_at' => now(),
        ]);
        DB::table('guild_shadow_claim_links')->where('character_id', $shadow->id)->delete();
        DB::table('guild_shadow_claim_drafts')->where('character_id', $shadow->id)->delete();
        ($this->activity)($guild, User::find($userId), 'roster', 'shadow_character_claimed',
            'Персонаж привязан к аккаунту.', $target, $target->name,
            metadata: ['shadow_character_id' => $shadow->id, 'officer_id' => $officerId, 'source' => $source]);
        ($this->replaceCharacter)($shadow, $target);
    }

    private function finishApplications(Guild $guild, Character $shadow, Character $target, int $officerId, int $userId): void
    {
        $applications = GuildApplication::query()->where('guild_id', $guild->id)
            ->where('character_id', $target->id)->whereIn('status', ['pending', 'invitation'])
            ->where(fn ($query) => $query->whereNull('shadow_character_id')->orWhere('shadow_character_id', $shadow->id))
            ->lockForUpdate()->get();
        foreach ($applications as $application) {
            $pending = $application->status === 'pending';
            $application->update([
                'status' => 'approved',
                'reviewed_at' => now(),
                'reviewed_by' => $pending ? $officerId : $userId,
            ]);
            if ($pending) {
                DB::afterCommit(fn () => ($this->notifyApproval)($application));
            }
        }
    }

    private function open(int $id, string $token, bool $lock = false): array
    {
        $query = DB::table('guild_shadow_claim_links')->where('character_id', $id)
            ->where('token_hash', hash('sha256', $token));
        $link = ($lock ? $query->lockForUpdate() : $query)->first();
        abort_if(! $link || ! hash_equals($link->token_hash, hash('sha256', $token))
            || Carbon::parse($link->expires_at)->lessThanOrEqualTo(now()), 410,
            'Ссылка недействительна или истекла. Попросите офицера прислать новую.');
        $guild = Guild::query()->findOrFail($link->guild_id);
        $shadow = $this->links->activeCharacter($guild, $id, $lock);
        abort_if((int) $guild->server_id !== (int) $shadow->server_id || (int) $guild->game_id !== (int) $shadow->game_id,
            409, 'Сервер персонажа и гильдии различаются.');

        return [$link, $guild, $shadow];
    }

    private function lockGuild(int $id, string $token): void
    {
        $issuedTo = DB::table('guild_shadow_claim_links')->where('character_id', $id)
            ->where('token_hash', hash('sha256', $token))->select('guild_id');
        Guild::query()->where('id', $issuedTo)->lockForUpdate()->first(['id']);
    }

    private function claimTarget(stdClass $link, Guild $guild, Character $shadow, User $user, bool $lock = false): ?Character
    {
        if ($link->requested_character_id === null) {
            return $this->links->matchingCharacter($shadow, $lock);
        }

        $query = $this->links->eligibleTargets($guild);
        $target = ($lock ? $query->lockForUpdate() : $query)->find($link->requested_character_id);
        abort_unless($target, 410, 'Выбранный персонаж больше недоступен для этой привязки.');
        abort_unless($target->user_id === $user->id, 403, 'Запрос адресован владельцу другого персонажа.');

        return $target;
    }

    private function blockedReason(User $user, Guild $guild, ?Character $target): ?string
    {
        if (! $target) {
            return null;
        }
        if ((int) $target->user_id !== (int) $user->id) {
            return 'Ник уже занят другим аккаунтом. Обратитесь к офицеру гильдии.';
        }
        if ($target->guildMember && (int) $target->guildMember->guild_id !== (int) $guild->id) {
            return 'Ваш персонаж уже состоит в другой гильдии.';
        }

        return null;
    }

    private function checkSelection(Guild $guild, Character $shadow, ?Character $target, User $user, string $version): array
    {
        $reason = $this->blockedReason($user, $guild, $target);
        if ($reason) {
            throw ValidationException::withMessages(['character' => $reason]);
        }
        $review = $this->links->review($guild, $shadow, $target);
        abort_unless(hash_equals($this->version($shadow, $target, $review, $this->summary($guild, $shadow)), $version),
            409, 'Данные карточки изменились. Обновите предпросмотр и подтвердите новые данные.');

        return $review;
    }

    private function requiresReview(stdClass $link, array $review): bool
    {
        return $review['conflicts'] && $link->conflicts_version !== $review['conflicts_version'];
    }

    private function summary(Guild $guild, Character $shadow): array
    {
        $parties = $shadow->rosterParties()->orderBy('constant_parties.id')->get(['constant_parties.id', 'name'])
            ->map->only(['id', 'name'])->all();

        return [
            'joined_at' => $shadow->guildMember?->joined_at?->toIso8601String(),
            'party' => $parties[0] ?? null,
            'parties' => $parties,
            'visits' => DB::table('event_history_participants')->join('event_histories', 'event_histories.id', '=', 'event_history_id')
                ->where('guild_id', $guild->id)->where('character_id', $shadow->id)->count(),
            'grants' => DB::table('guild_bank_item_grants')->where('guild_id', $guild->id)
                ->where('received_by_character_id', $shadow->id)->count(),
            'raids' => DB::table('raid_members')->join('raids', 'raids.id', '=', 'raid_id')
                ->where('guild_id', $guild->id)->where('character_id', $shadow->id)->count(),
            'dkp' => $guild->dkp_enabled ? ($this->balance)($guild, null, $shadow->id) : null,
        ];
    }

    private function version(Character $shadow, ?Character $target, array $review, array $summary): string
    {
        return hash('sha256', json_encode([
            $shadow->only(['id', 'name', 'game_id', 'localization_id', 'server_id', 'use_profile_avatar']),
            $shadow->gameClasses->modelKeys(),
            $target?->id,
            $target?->guildMember?->guild_id,
            $review['conflicts_version'],
            $summary,
        ], JSON_THROW_ON_ERROR));
    }

    private function fields(Character $shadow, int $userId, array $input = []): array
    {
        $defaults = [
            'name' => $shadow->name,
            'game_class_ids' => $shadow->gameClasses->modelKeys(),
            'use_profile_avatar' => $shadow->use_profile_avatar,
        ];
        $draft = DB::table('guild_shadow_claim_drafts')->where('character_id', $shadow->id)
            ->where('user_id', $userId)->value('fields');
        $fields = array_replace($defaults, $draft ? json_decode($draft, true, flags: JSON_THROW_ON_ERROR) : [],
            Arr::only($input, array_keys($defaults)));
        if (trim((string) $shadow->name) !== '') {
            $fields['name'] = $shadow->name;
        }

        return $fields;
    }

    private function validateProfile(Character $shadow, array $fields, bool $final): void
    {
        $profile = $fields + $shadow->only(['game_id', 'localization_id', 'server_id']);
        $request = StoreCharacterRequest::create('/', 'POST', $profile);
        $rules = $request->rules();
        if (! $final) {
            $rules['name'] = ['nullable', 'string', 'max:255'];
        }
        Validator::make($profile, $rules, $request->messages(), $request->attributes())->validate();
    }
}
