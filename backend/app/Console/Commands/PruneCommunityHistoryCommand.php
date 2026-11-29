<?php

namespace App\Console\Commands;

use Carbon\CarbonImmutable;
use Domains\Event\Enums\EventRecurrence;
use Domains\GuildAuction\Models\GuildAuctionLot;
use Illuminate\Console\Command;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use RuntimeException;
use Throwable;

class PruneCommunityHistoryCommand extends Command
{
    protected $signature = 'community:prune-history {--dry-run : Count expired records without deleting records or files}';

    protected $description = 'Prune community history and its attachments after three calendar months.';

    public function handle(): int
    {
        $cutoff = now()->toImmutable()->subMonthsNoOverflow(3);
        $this->info('Retention cutoff: '.$cutoff->toDateTimeString());

        $this->prune(DB::table('event_histories')->where('created_at', '<=', $cutoff));
        $this->prune(DB::table('guild_auction_lots')
            ->whereIn('status', [GuildAuctionLot::STATUS_CLOSED, GuildAuctionLot::STATUS_CANCELLED])
            ->whereRaw('COALESCE(closed_at, updated_at) <= ?', [$cutoff]));
        foreach ([
            'guild_applications' => 'created_at',
            'raid_applications' => 'created_at',
            'guild_bank_item_grants' => 'created_at',
            'constant_party_invitations' => 'created_at',
            'constant_party_former_members' => 'left_at',
            'constant_party_chat_messages' => 'created_at',
            'constant_party_storage_logs' => 'created_at',
            'constant_party_storage_item_grants' => 'created_at',
            'landing_cta_clicks' => 'created_at',
        ] as $table => $column) {
            $this->prune(DB::table($table)->where($column, '<=', $cutoff));
        }

        // Editable events and revocable grants still need the original ledger entry.
        $ledger = DB::table('guild_dkp_ledger_entries')->where('created_at', '<=', $cutoff);
        foreach (['event_history_id' => 'event_histories', 'guild_bank_item_grant_id' => 'guild_bank_item_grants'] as $key => $source) {
            $ledger->where(function (Builder $query) use ($key, $source, $cutoff): void {
                $query->whereNull($key)->orWhereIn($key, DB::table($source)->select('id')->where('created_at', '<=', $cutoff));
            });
        }
        $this->prune($ledger);

        $this->prune(DB::table('events')
            ->where(function (Builder $query): void {
                $query->whereNull('recurrence')->orWhere('recurrence', EventRecurrence::Once->value);
            })
            ->whereRaw('COALESCE(ends_at, starts_at) <= ?', [$cutoff]));

        $this->pruneEndedSeries($cutoff);
        if (! $this->option('dry-run') && ! $this->deleteExpiredFiles()) {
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

    private function deleteExpiredFiles(): bool
    {
        $success = true;
        $disk = Storage::disk('public');
        foreach (DB::table('expired_event_files')->lazyById(100, 'event_history_id') as $entry) {
            $id = (int) $entry->event_history_id;
            try {
                if (! $disk->deleteDirectory('event-history/'.$id)) {
                    throw new RuntimeException("Cannot delete attachments for expired event history {$id}.");
                }
                DB::table('expired_event_files')->where('event_history_id', $id)->delete();
            } catch (Throwable $exception) {
                report($exception);
                $this->error("Attachment cleanup will retry for event history {$id}.");
                $success = false;
            }
        }

        return $success;
    }
}
