<?php

use App\GuildActivityLog;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Guild\Models\Guild;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;

uses(RefreshDatabase::class);

it('keeps guild item transfer logs for a year and other guild activity for three months', function () {
    Carbon::setTestNow('2026-08-03 12:00:00');

    $user = User::factory()->create();
    $game = Game::query()->create([
        'name' => 'Retention Test Game',
        'slug' => 'retention-test-game',
        'is_active' => true,
    ]);
    $localization = Localization::query()->create([
        'game_id' => $game->id,
        'code' => 'ret',
        'name' => 'Retention Test Localization',
        'is_active' => true,
    ]);
    $server = Server::query()->create([
        'game_id' => $game->id,
        'localization_id' => $localization->id,
        'name' => 'Retention Test Server',
        'slug' => 'retention-test-server',
        'is_active' => true,
    ]);
    $guild = Guild::query()->create([
        'game_id' => $game->id,
        'localization_id' => $localization->id,
        'server_id' => $server->id,
        'name' => 'Retention Test Guild',
        'slug' => 'retention-test-guild',
        'owner_id' => $user->id,
        'is_recruiting' => false,
    ]);

    $expiredAtCutoff = GuildActivityLog::factory()->forGuild($guild)->create([
        'created_at' => now()->subMonthsNoOverflow(3),
    ]);
    $expiredBeforeCutoff = GuildActivityLog::factory()->forGuild($guild)->create([
        'created_at' => now()->subMonthsNoOverflow(3)->subSecond(),
    ]);
    $active = GuildActivityLog::factory()->forGuild($guild)->create([
        'created_at' => now()->subMonthsNoOverflow(3)->addSecond(),
    ]);
    $yearAgo = now()->toImmutable()->subYearNoOverflow();
    $expiredTransfers = [];
    $keptTransfers = [];
    foreach (['storage.grant.created', 'storage.grant.updated', 'storage.grant.deleted'] as $action) {
        $transfer = GuildActivityLog::factory()->forGuild($guild)->state([
            'category' => GuildActivityLog::CATEGORY_STORAGE,
            'action' => $action,
        ]);
        $expiredTransfers[] = $transfer->create(['created_at' => $yearAgo])->id;
        $keptTransfers[] = $transfer->create(['created_at' => $yearAgo->addSecond()])->id;
    }
    $itemEdit = GuildActivityLog::factory()->forGuild($guild)->create([
        'category' => GuildActivityLog::CATEGORY_STORAGE,
        'action' => 'storage.item.updated',
        'created_at' => now()->subMonthsNoOverflow(3),
    ]);

    Artisan::call('guild-activity:prune-expired');

    expect(GuildActivityLog::query()->find($expiredAtCutoff->id))->toBeNull()
        ->and(GuildActivityLog::query()->find($expiredBeforeCutoff->id))->toBeNull()
        ->and(GuildActivityLog::query()->find($active->id))->not->toBeNull()
        ->and(GuildActivityLog::query()->find($itemEdit->id))->toBeNull()
        ->and(GuildActivityLog::query()->whereKey($expiredTransfers)->count())->toBe(0)
        ->and(GuildActivityLog::query()->whereKey($keptTransfers)->count())->toBe(3)
        ->and(Artisan::output())->toContain('Deleted 6 expired guild activity log(s).');
});
