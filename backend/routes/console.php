<?php

use App\Console\Commands\CloseExpiredGuildAuctionLotsCommand;
use App\Console\Commands\NotifyDiscordEventsStartingCommand;
use App\Console\Commands\PruneCommunityHistoryCommand;
use App\Console\Commands\PruneExpiredGuildActivityLogsCommand;
use App\Console\Commands\PruneExpiredNotificationsCommand;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('guilds:prune-shadow-links', function (): void {
    DB::table('guild_shadow_claim_links')->where('expires_at', '<=', now())->delete();
    DB::table('constant_party_claim_links')->where('expires_at', '<=', now())->delete();
})->purpose('Удалить просроченные ключи привязки персонажей');

Schedule::command('guilds:prune-shadow-links')->everyMinute()->withoutOverlapping();

// Discord-оповещение «Начало гильдейского события (за 10 мин)».
// Команда сама вычисляет окно 9..10 минут до старта и защищена кешем от дублей.
// withoutOverlapping — на случай долгой отправки в Discord (1 мин tick может пересечься).
Schedule::command(NotifyDiscordEventsStartingCommand::class)
    ->everyMinute()
    ->withoutOverlapping(5)
    ->runInBackground();

Schedule::command(CloseExpiredGuildAuctionLotsCommand::class)
    ->everyMinute()
    ->withoutOverlapping(5)
    ->runInBackground();

Schedule::command(PruneExpiredNotificationsCommand::class)
    ->daily()
    ->withoutOverlapping();

Schedule::command(PruneExpiredGuildActivityLogsCommand::class)
    ->daily()
    ->withoutOverlapping();

Schedule::command(PruneCommunityHistoryCommand::class)
    ->dailyAt('03:15')
    ->withoutOverlapping();
