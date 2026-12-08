<?php

namespace App\Console\Commands;

use App\GuildActivityLog;
use Illuminate\Console\Command;
use Illuminate\Database\Eloquent\Builder;

class PruneExpiredGuildActivityLogsCommand extends Command
{
    protected $signature = 'guild-activity:prune-expired';

    protected $description = 'Delete item transfer logs after one year and other guild activity logs after three months.';

    public function handle(): int
    {
        $now = now()->toImmutable();
        $deleted = GuildActivityLog::query()
            ->where('created_at', '<=', $now->subMonthsNoOverflow(3))
            ->where(function (Builder $query) use ($now): void {
                $query->where('action', 'not like', 'storage.grant.%')
                    ->orWhere('created_at', '<=', $now->subYearNoOverflow());
            })
            ->delete();

        $this->info("Deleted {$deleted} expired guild activity log(s).");

        return self::SUCCESS;
    }
}
