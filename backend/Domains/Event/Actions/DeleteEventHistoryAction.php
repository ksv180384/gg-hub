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
            $urls = $history->screenshots()->pluck('url');
            ($this->syncEventHistoryDkpLedgerAction)->clear($history);
            $history->delete();

            DB::afterCommit(function () use ($urls) {
                foreach ($urls as $url) {
                    $this->eventHistoryScreenshotService->deleteByUrl($url);
                }
            });
        });
    }
}
