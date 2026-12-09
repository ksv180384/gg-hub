<?php

namespace App\Console\Commands;

use App\Services\EventHistoryScreenshotService;
use Carbon\CarbonImmutable;
use Domains\Character\Actions\PruneArchivedShadowCharactersAction;
use Domains\ConstantParty\Models\ConstantPartyStorageLog;
use Domains\Event\Enums\EventRecurrence;
use Domains\GuildAuction\Models\GuildAuctionLot;
use Illuminate\Console\Command;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class PruneCommunityHistoryCommand extends Command
{
    protected $signature = 'community:prune-history {--dry-run : Count expired records without deleting records or files}';

    protected $description = 'Prune expired community history and attachments, then delete unreferenced archived shadow characters.';

    public function handle(EventHistoryScreenshotService $screenshots, PruneArchivedShadowCharactersAction $pruneShadows): int
    {
        $now = now()->toImmutable();
        $cutoff = $now->subMonthsNoOverflow(3);
        $annualCutoff = $now->subYearNoOverflow();
        $this->info('History cutoff: '.$cutoff->toDateTimeString());
        $this->info('Item transfer and DKP cutoff: '.$annualCutoff->toDateTimeString());

        $this->prune(DB::table('event_histories')->where('created_at', '<=', $cutoff));
        $this->prune(DB::table('guild_auction_lots')
            ->whereIn('status', [GuildAuctionLot::STATUS_CLOSED, GuildAuctionLot::STATUS_CANCELLED])
            ->whereRaw('COALESCE(closed_at, updated_at) <= ?', [$cutoff]));
        foreach ([
            'guild_applications' => 'created_at',
            'raid_applications' => 'created_at',
            'constant_party_invitations' => 'created_at',
            'constant_party_former_members' => 'left_at',
            'constant_party_chat_messages' => 'created_at',
            'landing_cta_clicks' => 'created_at',
        ] as $table => $column) {
            $this->prune(DB::table($table)->where($column, '<=', $cutoff));
        }

        foreach (['guild_bank_item_grants', 'constant_party_storage_item_grants'] as $table) {
            $this->prune(DB::table($table)->where('created_at', '<=', $annualCutoff));
        }
        $this->prune(DB::table('constant_party_storage_logs')
            ->where('created_at', '<=', $cutoff)
            ->where(function (Builder $query) use ($annualCutoff): void {
                $query->whereNotIn('action', [ConstantPartyStorageLog::ACTION_ITEM_GRANTED, ConstantPartyStorageLog::ACTION_GRANT_REVOKED])
                    ->orWhere('created_at', '<=', $annualCutoff);
            }));

        // Editable events and revocable grants still need the original ledger entry.
        $ledger = DB::table('guild_dkp_ledger_entries')->where('created_at', '<=', $annualCutoff);
        foreach ([
            'event_history_id' => ['event_histories', $cutoff],
            'guild_bank_item_grant_id' => ['guild_bank_item_grants', $annualCutoff],
        ] as $key => [$source, $sourceCutoff]) {
            $ledger->where(function (Builder $query) use ($key, $source, $sourceCutoff): void {
                $query->whereNull($key)->orWhereIn($key, DB::table($source)->select('id')->where('created_at', '<=', $sourceCutoff));
            });
        }
        $this->prune($ledger);

        $this->prune(DB::table('events')
            ->where(function (Builder $query): void {
                $query->whereNull('recurrence')->orWhere('recurrence', EventRecurrence::Once->value);
            })
            ->whereRaw('COALESCE(ends_at, starts_at) <= ?', [$cutoff]));

        $this->pruneEndedSeries($cutoff);
        $dryRun = (bool) $this->option('dry-run');
        $count = $pruneShadows(dryRun: $dryRun);
        $this->line(($dryRun ? 'Archived shadows already unreferenced: ' : 'Archived shadows deleted: ').$count);
        if (! $this->option('dry-run') && ! $this->deleteExpiredFiles($screenshots)) {
            return self::FAILURE;
        }

        return self::SUCCESS;
    }

    private function prune(Builder $expired): void
    {
        if ($this->option('dry-run')) {
            $this->line($expired->from.': '.$expired->count());

            return;
        }

        $deleted = 0;
        (clone $expired)->select('id')->chunkById(500, function (Collection $rows) use ($expired, &$deleted): void {
            $batch = (clone $expired)->whereIn('id', $rows->pluck('id'));
            if ($expired->from === 'event_histories') {
                $deleted += $this->expireEventHistories($batch);
            } else {
                $deleted += $batch->delete();
            }
        });
        $this->line($expired->from.': '.$deleted);
    }

    private function expireEventHistories(Builder $batch): int
    {
        return DB::transaction(function () use ($batch): int {
            $ids = (clone $batch)->lockForUpdate()->pluck('id');
            if ($ids->isEmpty()) {
                return 0;
            }

            // Commit the file cleanup request together with the history deletion.
            DB::table('expired_event_files')->insertOrIgnore($ids->map(
                static fn (int $id): array => ['event_history_id' => $id],
            )->all());

            return $batch->whereIn('id', $ids)->delete();
        }, 3);
    }

    private function pruneEndedSeries(CarbonImmutable $cutoff): void
    {
        $series = DB::table('events')->where('recurrence', '!=', EventRecurrence::Once->value)
            ->where('recurrence_ends_at', '<=', $cutoff);
        $expired = 0;
        (clone $series)->select('id')->chunkById(500, function (Collection $rows) use ($series, $cutoff, &$expired): void {
            $expired += DB::transaction(function () use ($series, $cutoff, $rows): int {
                $batch = (clone $series)->whereIn('id', $rows->pluck('id'));
                $records = (clone $batch)->select('id', 'starts_at', 'ends_at', 'recurrence_ends_at');
                if (! $this->option('dry-run')) {
                    $records->lockForUpdate();
                }

                $ids = $records->get()->filter(static function (object $event) use ($cutoff): bool {
                    $start = CarbonImmutable::parse($event->starts_at);
                    $duration = $event->ends_at ? max(0, CarbonImmutable::parse($event->ends_at)->timestamp - $start->timestamp) : 0;

                    return CarbonImmutable::parse($event->recurrence_ends_at)->addSeconds($duration)->lte($cutoff);
                })->pluck('id');

                return $this->option('dry-run') ? $ids->count() : $batch->whereIn('id', $ids)->delete();
            }, 3);
        });
        $this->line('Recurring events: '.$expired);
    }

    private function deleteExpiredFiles(EventHistoryScreenshotService $screenshots): bool
    {
        $success = true;
        foreach (DB::table('expired_event_files')->lazyById(100, 'event_history_id') as $entry) {
            $id = (int) $entry->event_history_id;
            if (! $screenshots->deleteReportFiles($id)) {
                $this->error("Attachment cleanup will retry for event history {$id}.");
                $success = false;
            }
        }

        return $success;
    }
}
