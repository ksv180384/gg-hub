<?php

namespace Domains\GuildDkp\Actions;

use Domains\Guild\Models\Guild;
use Domains\GuildDkp\Models\GuildUserDkpBalance;

class GetGuildUserDkpBalanceAction
{
    public function __invoke(Guild $guild, ?int $userId, ?int $characterId = null): int
    {
        return (int) (GuildUserDkpBalance::forOwner($guild->id, $userId, $characterId)
            ->value('balance') ?? 0);
    }
}
