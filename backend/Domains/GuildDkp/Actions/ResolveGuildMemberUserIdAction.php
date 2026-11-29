<?php

namespace Domains\GuildDkp\Actions;

use Domains\Character\Models\Character;
use Domains\Guild\Models\Guild;
use Domains\GuildBank\Models\GuildBankItemGrant;
use Domains\GuildDkp\Models\GuildDkpLedgerEntry;
use Domains\GuildDkp\Models\GuildUserDkpBalance;
use Illuminate\Validation\ValidationException;

class ResolveGuildMemberUserIdAction
{
    public function forRefund(Guild $guild, GuildBankItemGrant $grant): ?int
    {
        $debit = GuildDkpLedgerEntry::query()
            ->where('guild_id', $guild->id)
            ->where('guild_bank_item_grant_id', $grant->id)
            ->where('amount', '<', 0)
            ->first();

        if ($debit?->shadow_character_id !== null) {
            return GuildUserDkpBalance::forOwner($guild->id, null, $debit->shadow_character_id)
                ->value('transferred_to_user_id');
        }

        return $debit?->user_id ?? $this($guild, (int) $grant->received_by_character_id);
    }

    public function __invoke(Guild $guild, int $characterId): ?int
    {
        $character = Character::query()
            ->whereHas('guildMember', fn ($member) => $member->where('guild_id', $guild->id))
            ->find($characterId, ['id', 'user_id']);

        if ($character === null) {
            throw ValidationException::withMessages(['character_id' => 'Участник гильдии не найден.']);
        }

        return $character->user_id === null ? null : (int) $character->user_id;
    }
}
