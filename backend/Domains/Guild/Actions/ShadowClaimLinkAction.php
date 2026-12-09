<?php

namespace Domains\Guild\Actions;

use App\Actions\GuildActivity\RecordGuildActivityAction;
use Domains\Character\Models\Character;
use Domains\Guild\Models\Guild;
use Domains\Notification\Models\Notification;
use Domains\User\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ShadowClaimLinkAction
{
    public function __construct(
        private MergeShadowGuildCharacterAction $merge,
        private RecordGuildActivityAction $activity,
    ) {}

    public function eligibleTargets(Guild $guild): Builder
    {
        return Character::query()
            ->where('game_id', $guild->game_id)->where('server_id', $guild->server_id)
            ->whereHas('user', fn (Builder $owner) => $owner->whereNull('banned_at'))
            ->whereDoesntHave('guildMember', fn (Builder $member) => $member->where('guild_id', '!=', $guild->id));
    }

    public function status(Guild $guild, int $id, ?int $targetId = null): array
    {
        $shadow = $this->activeCharacter($guild, $id);
        $target = $targetId ? $this->eligibleTargets($guild)->findOrFail($targetId) : $this->matchingCharacter($shadow);
        $link = DB::table('guild_shadow_claim_links as link')->where('link.character_id', $id)
            ->leftJoin('characters as target', 'target.id', '=', 'link.requested_character_id')
            ->where('link.expires_at', '>', now())->first(['link.expires_at', 'target.name']);

        return $this->review($guild, $shadow, $target) + [
            'expires_at' => $link ? Carbon::parse($link->expires_at)->toIso8601String() : null,
            'requested_character_name' => $link?->name,
        ];
    }

    public function issue(Guild $guild, int $id, User $officer, array $data): array
    {
        return DB::transaction(function () use ($guild, $id, $officer, $data) {
            $shadow = $this->activeCharacter($guild, $id, true);
            $personal = isset($data['target_character_id']);
            $target = $personal
                ? $this->eligibleTargets($guild)->lockForUpdate()->findOrFail($data['target_character_id'])
                : $this->matchingCharacter($shadow);
            $review = $this->review($guild, $shadow, $target);
            $choices = $this->confirmReview($review, $data);

            $token = bin2hex(random_bytes(32));
            $expires = now()->addDay();
            DB::table('guild_shadow_claim_links')->updateOrInsert(['character_id' => $id], [
                'guild_id' => $guild->id,
                'issued_by' => $officer->id,
                'requested_character_id' => $personal ? $target->id : null,
                'token_hash' => hash('sha256', $token),
                'expires_at' => $expires,
                'resolutions' => json_encode($choices, JSON_THROW_ON_ERROR),
                'conflicts_version' => $review['conflicts_version'],
            ]);

            $path = "/claim-character/{$id}#{$token}";
            if ($personal) {
                Notification::create([
                    'user_id' => $target->user_id,
                    'game_id' => $guild->game_id,
                    'guild_id' => $guild->id,
                    'message' => "Гильдия «{$guild->name}» предлагает привязать карточку «{$shadow->name}» к вашему персонажу «{$target->name}».",
                    'link' => $path,
                ]);
            }
            ($this->activity)($guild, $officer, 'roster', 'shadow_link_issued',
                $personal ? "Запрос привязки отправлен владельцу персонажа «{$target->name}»." : 'Выдана ссылка для привязки персонажа.',
                $shadow, $shadow->name);

            return ['path' => $personal ? null : $path, 'expires_at' => $expires->toIso8601String()];
        }, 3);
    }

    public function revoke(Guild $guild, int $id, User $officer): void
    {
        DB::transaction(function () use ($guild, $id, $officer) {
            $shadow = $this->activeCharacter($guild, $id, true);
            $deleted = DB::table('guild_shadow_claim_links')->where('character_id', $id)->delete();
            if ($deleted) {
                ($this->activity)($guild, $officer, 'roster', 'shadow_link_revoked', 'Ссылка для привязки отозвана.', $shadow, $shadow->name);
            }
        }, 3);
    }

    public function activeCharacter(Guild $guild, int $id, bool $lock = false): Character
    {
        $query = Character::query()->activeShadowsIn($guild->id);

        return ($lock ? $query->lockForUpdate() : $query)->findOrFail($id);
    }

    public function matchingCharacter(Character $shadow, bool $lock = false): ?Character
    {
        $query = Character::query()->where('server_id', $shadow->server_id)
            ->whereRaw('owned_name = LOWER(TRIM(?))', [$shadow->name]);

        return ($lock ? $query->lockForUpdate() : $query)->first();
    }

    public function review(Guild $guild, Character $shadow, ?Character $target): array
    {
        $conflicts = [];
        if ($target && (! $target->guildMember || (int) $target->guildMember->guild_id === (int) $guild->id)) {
            $conflicts = $this->merge->preview($guild, $shadow, $target);
        }

        return [
            'conflicts' => $conflicts,
            'conflicts_version' => hash('sha256', json_encode([$target?->id, $conflicts], JSON_THROW_ON_ERROR)),
        ];
    }

    /** @return array<string, string> */
    public function confirmReview(array $review, array $data): array
    {
        $choices = $data['resolutions'] ?? [];
        if (! is_array($choices) || array_diff_key($review['conflicts'], $choices) || array_diff_key($choices, $review['conflicts'])) {
            throw ValidationException::withMessages(['resolutions' => 'Выберите итоговую запись для каждого совпадения.']);
        }
        foreach ($choices as $choice) {
            if (! in_array($choice, ['shadow', 'target'], true)) {
                throw ValidationException::withMessages(['resolutions' => 'Выберите одну из двух записей.']);
            }
        }
        if ($choices && ($data['conflicts_version'] ?? null) !== $review['conflicts_version']) {
            abort(409, 'Состав изменился. Обновите сравнение и повторите выбор.');
        }

        return $choices;
    }
}
