<?php

namespace Domains\GuildDkp\Actions;

use Carbon\CarbonInterface;
use Domains\Guild\Models\Guild;
use Domains\GuildDkp\Enums\GuildDkpLedgerSource;
use Domains\GuildDkp\Models\GuildDkpLedgerEntry;
use Domains\GuildDkp\Models\GuildUserDkpBalance;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class RecordGuildDkpLedgerEntryAction
{
    /**
     * @param  array{
     *     user_id: int|null,
     *     amount: int,
     *     occurred_at?: CarbonInterface|string|null,
     *     source: GuildDkpLedgerSource,
     *     event_history_id?: int|null,
     *     event_history_participant_id?: int|null,
     *     guild_bank_item_grant_id?: int|null,
     *     guild_bank_item_id?: int|null,
     *     character_id?: int|null,
     *     actor_user_id?: int|null,
     *     reason?: string|null,
     * }  $data
     */
    public function __invoke(Guild $guild, array $data): GuildDkpLedgerEntry
    {
        return DB::transaction(fn () => $this->record($guild, $data), 3);
    }

    private function record(Guild $guild, array $data): GuildDkpLedgerEntry
    {
        $userId = $data['user_id'];
        $characterId = $data['character_id'] ?? null;
        $owner = GuildUserDkpBalance::ownerKey($userId, $characterId);
        GuildUserDkpBalance::query()->firstOrCreate(['guild_id' => $guild->id, ...$owner], ['balance' => 0]);

        $balance = GuildUserDkpBalance::forOwner($guild->id, $userId, $characterId)
            ->lockForUpdate()
            ->firstOrFail();
        if ($balance->transferred_to_user_id !== null) {
            throw new \LogicException('Временный счёт закрыт после привязки персонажа.');
        }

        $nextBalance = (int) $balance->balance + (int) $data['amount'];
        $balance->balance = $nextBalance;
        $balance->save();

        $occurredAt = $data['occurred_at'] ?? null;
        if ($occurredAt !== null && ! $occurredAt instanceof CarbonInterface) {
            $occurredAt = Carbon::parse($occurredAt);
        }

        return GuildDkpLedgerEntry::query()->create([
            'guild_id' => $guild->id,
            'user_id' => $userId,
            'shadow_character_id' => $balance->shadow_character_id,
            'amount' => (int) $data['amount'],
            'occurred_at' => $occurredAt ?? now(),
            'source' => $data['source'],
            'event_history_id' => $data['event_history_id'] ?? null,
            'event_history_participant_id' => $data['event_history_participant_id'] ?? null,
            'guild_bank_item_grant_id' => $data['guild_bank_item_grant_id'] ?? null,
            'guild_bank_item_id' => $data['guild_bank_item_id'] ?? null,
            'character_id' => $data['character_id'] ?? null,
            'actor_user_id' => $data['actor_user_id'] ?? null,
            'reason' => isset($data['reason']) ? trim((string) $data['reason']) : null,
            'balance_after' => $nextBalance,
        ]);
    }
}
