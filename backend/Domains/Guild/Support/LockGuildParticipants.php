<?php

namespace Domains\Guild\Support;

use Domains\Guild\Models\Guild;
use Domains\Guild\Models\GuildMember;
use Illuminate\Validation\ValidationException;

final class LockGuildParticipants
{
    /** Called inside the transaction that writes attendance, a grant or a raid roster. */
    public static function forWrite(int $guildId, array $characterIds = []): void
    {
        Guild::query()->whereKey($guildId)->lockForUpdate()->firstOrFail(['id']);
        $ids = array_values(array_unique(array_filter($characterIds)));

        if ($ids !== [] && GuildMember::query()->where('guild_id', $guildId)
            ->whereIn('character_id', $ids)->count() !== count($ids)) {
            throw ValidationException::withMessages(['character_id' => 'Состав гильдии изменился. Обновите список участников.']);
        }
    }
}
