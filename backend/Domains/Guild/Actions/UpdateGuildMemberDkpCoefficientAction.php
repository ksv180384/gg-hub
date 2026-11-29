<?php

namespace Domains\Guild\Actions;

use Domains\Guild\Models\Guild;
use Domains\Guild\Models\GuildMember;
use Domains\Guild\Support\LockGuildParticipants;
use Illuminate\Support\Facades\DB;

/**
 * Обновляет коэффициент ДКП участника гильдии (по character_id).
 */
final class UpdateGuildMemberDkpCoefficientAction
{
    public function __invoke(Guild $guild, int $characterId, float $dkpCoefficient): GuildMember
    {
        return DB::transaction(function () use ($guild, $characterId, $dkpCoefficient) {
            LockGuildParticipants::forWrite($guild->id, [$characterId]);
            $member = $guild->members()->where('character_id', $characterId)->firstOrFail();
            $member->update(['dkp_coefficient' => $dkpCoefficient]);

            return $member->load(['character.gameClasses', 'guildRole']);
        });
    }
}
