<?php

namespace Domains\Event\Actions;

use App\Services\EventHistoryScreenshotService;
use Domains\Event\Models\EventHistory;
use Domains\Guild\Support\LockGuildParticipants;
use Domains\GuildDkp\Actions\SyncEventHistoryDkpLedgerAction;
use Illuminate\Support\Facades\DB;

class DeleteEventHistoryAction
{
    public function __construct(
        private SyncEventHistoryDkpLedgerAction $syncEventHistoryDkpLedgerAction,
        private EventHistoryScreenshotService $eventHistoryScreenshotService,
    ) {}

    public function __invoke(EventHistory $history): void
    {
        DB::transaction(function () use ($history) {
            LockGuildParticipants::forWrite($history->guild_id);
            $history = EventHistory::query()->lockForUpdate()->findOrFail($history->id);
            ($this->syncEventHistoryDkpLedgerAction)->clear($history);
            DB::table('expired_event_files')->insertOrIgnore(['event_history_id' => $history->id]);
            $history->delete();

            DB::afterCommit(fn () => $this->eventHistoryScreenshotService->deleteReportFiles($history->id));
        });
    }
}
