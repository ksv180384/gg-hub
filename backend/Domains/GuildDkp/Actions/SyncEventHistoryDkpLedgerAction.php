<?php

namespace Domains\GuildDkp\Actions;

use Domains\Event\Models\EventHistory;
use Domains\GuildDkp\Enums\GuildDkpLedgerSource;
use Domains\GuildDkp\Models\GuildDkpLedgerEntry;
use Domains\GuildDkp\Models\GuildUserDkpBalance;
use Domains\GuildDkp\Support\CalculateEventParticipantDkpPoints;
use Illuminate\Support\Facades\DB;

class SyncEventHistoryDkpLedgerAction
{
    public function __construct(
        private RecordGuildDkpLedgerEntryAction $recordGuildDkpLedgerEntryAction,
    ) {}

    public function __invoke(EventHistory $history, bool $previouslyScored = false): void
    {
        $history->loadMissing(['guild', 'titleReference', 'participants.character:id,user_id']);

        $guild = $history->guild;
        if ($guild === null || (! $guild->dkp_enabled && ! $previouslyScored)) {
            $this->clearEventLedger($history);

            return;
        }

        DB::transaction(function () use ($history, $guild): void {
            $this->clearEventLedger($history);

            $basePoints = $history->dkp_base_points === null ? null : (int) $history->dkp_base_points;
            if ($basePoints === null) {
                return;
            }

            $distributeTotal = (bool) ($history->distribute_dkp_to_participants
                ?? $history->titleReference?->distribute_dkp_to_participants
                ?? false);

            $participantPayloads = $history->participants
                ->values()
                ->map(fn ($participant) => [
                    'character_id' => $participant->character_id,
                    'dkp_coefficient' => $participant->dkp_coefficient,
                    'dkp_points_override' => $participant->dkp_points_override === null
                        ? null
                        : (int) $participant->dkp_points_override,
                ])
                ->all();

            $amounts = CalculateEventParticipantDkpPoints::resolveAll(
                $basePoints,
                $distributeTotal,
                $participantPayloads,
            );

            foreach ($history->participants->values() as $index => $participant) {
                if ($participant->character_id === null) {
                    continue;
                }

                $amount = $amounts[$index] ?? null;

                if ($amount === null || $amount === 0) {
                    continue;
                }

                $userId = $participant->character->user_id;

                ($this->recordGuildDkpLedgerEntryAction)($guild, [
                    'user_id' => $userId,
                    'amount' => $amount,
                    'occurred_at' => $history->occurred_at,
                    'source' => GuildDkpLedgerSource::Event,
                    'event_history_id' => $history->id,
                    'event_history_participant_id' => $participant->id,
                    'character_id' => (int) $participant->character_id,
                    'reason' => $history->titleReference?->name,
                ]);
            }
        });
    }

    public function clear(EventHistory $history): void
    {
        DB::transaction(fn () => $this->clearEventLedger($history));
    }

    private function clearEventLedger(EventHistory $history): void
    {
        $entries = GuildDkpLedgerEntry::query()
            ->where('event_history_id', $history->id)
            ->where('source', GuildDkpLedgerSource::Event)
            ->lockForUpdate()
            ->get();

        foreach ($entries as $entry) {
            $this->reverseEntry($entry);
        }
    }

    private function reverseEntry(GuildDkpLedgerEntry $entry): void
    {
        $balance = GuildUserDkpBalance::forOwner($entry->guild_id, $entry->user_id, $entry->shadow_character_id)
            ->lockForUpdate()
            ->first();

        if ($balance?->transferred_to_user_id !== null) {
            $entry->update(['source' => GuildDkpLedgerSource::HistoricalEvent]);
            ($this->recordGuildDkpLedgerEntryAction)($entry->guild, [
                'source' => GuildDkpLedgerSource::HistoricalEventCorrection,
                'user_id' => $balance->transferred_to_user_id,
                'amount' => -$entry->amount,
                'character_id' => $entry->character_id,
                'event_history_id' => $entry->event_history_id,
                'reason' => 'Пересчёт события после привязки персонажа',
            ]);

            return;
        }

        $balance?->decrement('balance', $entry->amount);
        $entry->delete();
    }
}
