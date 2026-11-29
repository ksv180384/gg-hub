<?php

namespace Domains\GuildDkp\Actions;

use Domains\Character\Models\Character;
use Domains\Guild\Models\Guild;
use Domains\GuildDkp\Enums\GuildDkpLedgerSource;
use Domains\GuildDkp\Models\GuildUserDkpBalance;
use Illuminate\Support\Facades\DB;

final class TransferShadowDkpAction
{
    public function __construct(private RecordGuildDkpLedgerEntryAction $recordEntry) {}

    public function __invoke(Guild $guild, Character $shadow, int $userId): void
    {
        DB::transaction(function () use ($guild, $shadow, $userId): void {
            $temporaryBalance = GuildUserDkpBalance::forOwner($guild->id, null, $shadow->id)
                ->lockForUpdate()
                ->first();

            if ($temporaryBalance === null || (int) $temporaryBalance->transferred_to_user_id === $userId) {
                return;
            }
            if ($temporaryBalance->transferred_to_user_id !== null) {
                throw new \LogicException('Счёт уже перенесён другому игроку.');
            }

            $amount = (int) $temporaryBalance->balance;
            if ($amount !== 0) {
                $context = [
                    'source' => GuildDkpLedgerSource::ShadowTransfer,
                    'reason' => 'Перенос остатка при привязке персонажа '.$shadow->name,
                    'character_id' => $shadow->id,
                ];
                ($this->recordEntry)($guild, [...$context, 'user_id' => null, 'amount' => -$amount]);
                ($this->recordEntry)($guild, [...$context, 'user_id' => $userId, 'amount' => $amount]);
            }
            $temporaryBalance->update(['transferred_to_user_id' => $userId]);
        }, 3);
    }
}
