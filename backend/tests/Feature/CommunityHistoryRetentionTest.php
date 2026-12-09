<?php

use Domains\Character\Models\Character;
use Domains\Event\Actions\DeleteEventHistoryAction;
use Domains\Event\Actions\UpdateEventHistoryAction;
use Domains\Event\Models\EventHistory;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Guild\Models\Guild;
use Domains\GuildBank\Actions\RevokeGuildBankItemGrantAction;
use Domains\GuildBank\Models\GuildBankItemGrant;
use Domains\User\Models\User;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

beforeEach(function () {
    $this->travelTo(Carbon::parse('2026-05-31 12:00:00'));
    $this->cutoff = Carbon::parse('2026-02-28 12:00:00')->toImmutable();
    Storage::fake('public');

    $user = User::factory()->create();
    $game = Game::create(['name' => 'Game', 'slug' => 'test-game']);
    $localization = Localization::create(['game_id' => $game->id, 'code' => 'ru', 'name' => 'RU']);
    $server = Server::create([
        'game_id' => $game->id,
        'localization_id' => $localization->id,
        'name' => 'Server',
        'slug' => 'server',
    ]);
    $this->world = ['game_id' => $game->id, 'localization_id' => $localization->id, 'server_id' => $server->id];
    $this->userId = $user->id;
    $this->guildId = Guild::create($this->world + ['owner_id' => $user->id, 'name' => 'Guild', 'slug' => 'guild'])->id;
    $this->characterId = Character::create($this->world + ['user_id' => $user->id, 'name' => 'Member'])->id;
});

it('expires applications including pending invitations and their discussions without changing membership', function () {
    $guild = ['guild_id' => $this->guildId];
    $member = $guild + ['character_id' => $this->characterId];
    DB::table('guild_members')->insert($member + ['joined_at' => $this->cutoff]);
    $raid = DB::table('raids')->insertGetId($guild + ['name' => 'Raid']);
    $raidApplication = DB::table('raid_applications')->insertGetId([
        'character_id' => $this->characterId,
        'raid_id' => $raid,
        'created_at' => $this->cutoff,
    ]);
    foreach ([$this->cutoff, $this->cutoff->addSecond()] as $index => $createdAt) {
        foreach ([null, $this->characterId] as $inviter) {
            $id = DB::table('guild_applications')->insertGetId($member + [
                'invited_by_character_id' => $inviter,
                'form_data' => json_encode(['screenshot' => 'https://example.org/image.png']),
                'created_at' => $createdAt,
                'updated_at' => now(),
            ]);
            $applicationIds[$index][] = $id;
            $comment = ['guild_application_id' => $id, 'user_id' => $this->userId];
            DB::table('guild_application_comments')->insert($comment + ['character_id' => $this->characterId, 'body' => 'Reply']);
            DB::table('guild_application_votes')->insert($comment + ['vote' => 1]);
        }
    }

    $this->artisan('community:prune-history')->assertSuccessful();
    expect(DB::table('guild_applications')->orderBy('id')->pluck('id')->all())->toBe($applicationIds[1]);
    foreach (['guild_application_comments', 'guild_application_votes'] as $table) {
        expect(DB::table($table)->orderBy('id')->pluck('guild_application_id')->all())->toBe($applicationIds[1]);
    }
    $this->assertDatabaseMissing('raid_applications', ['id' => $raidApplication]);
    $this->assertDatabaseHas('raids', ['id' => $raid]);
    $this->assertDatabaseHas('guild_members', $member);
});

it('deletes archived shadows only after the last guild or party record expires', function (bool $guildGrant) {
    $party = DB::table('constant_parties')->insertGetId($this->world + [
        'leader_character_id' => $this->characterId, 'created_by_user_id' => $this->userId, 'name' => 'CP',
    ]);
    $scope = ['shadow_party_id' => $party, 'shadow_archived_at' => $this->cutoff, 'name' => 'Fox'];
    $shadow = Character::create($scope + $this->world)->id;
    $unreferenced = Character::create($scope + $this->world)->id;
    $active = Character::create($this->world + ['shadow_party_id' => $party, 'name' => 'Fox'])->id;
    $inRoster = Character::create($scope + $this->world)->id;
    DB::table('constant_party_members')->insert(['constant_party_id' => $party, 'character_id' => $inRoster]);
    $owned = Character::create($this->world + ['user_id' => $this->userId, 'shadow_archived_at' => now(), 'name' => 'Owned'])->id;
    $yearAgo = now()->toImmutable()->subYearNoOverflow();

    DB::table('constant_party_former_members')->insert([
        'constant_party_id' => $party, 'character_id' => $shadow, 'left_at' => $this->cutoff,
    ]);
    if ($guildGrant) {
        $item = DB::table('guild_bank_items')->insertGetId(['guild_id' => $this->guildId, 'name' => 'Ring']);
        $table = 'guild_bank_item_grants';
        $grant = ['guild_id' => $this->guildId, 'guild_bank_item_id' => $item, 'reason' => 'Reward', 'granted_at' => $yearAgo];
    } else {
        $item = DB::table('constant_party_storage_items')->insertGetId([
            'constant_party_id' => $party, 'name' => 'Ring', 'created_by_character_id' => $this->characterId,
        ]);
        $table = 'constant_party_storage_item_grants';
        $grant = ['constant_party_id' => $party, 'item_id' => $item];
    }
    DB::table($table)->insert($grant + [
        'received_by_character_id' => $shadow, 'granted_by_character_id' => $this->characterId, 'created_at' => $yearAgo->addSecond(),
    ]);
    DB::table('guild_user_dkp_balances')->insert(['guild_id' => $this->guildId, 'shadow_character_id' => $shadow, 'balance' => 10]);

    $this->artisan('community:prune-history --dry-run')->expectsOutput('Archived shadows already unreferenced: 1')->assertSuccessful();
    $this->assertDatabaseHas('characters', ['id' => $unreferenced]);
    $this->artisan('community:prune-history')->expectsOutput('Archived shadows deleted: 1')->assertSuccessful();
    $this->assertDatabaseMissing('characters', ['id' => $unreferenced]);
    $this->assertDatabaseMissing('constant_party_former_members', ['character_id' => $shadow]);
    $this->assertDatabaseHas('characters', ['id' => $shadow]);
    $this->assertDatabaseHas($table, ['received_by_character_id' => $shadow]);
    $this->assertDatabaseHas('guild_user_dkp_balances', ['shadow_character_id' => $shadow, 'balance' => 10]);

    $this->travel(1)->seconds();
    $this->artisan('community:prune-history')->expectsOutput('Archived shadows deleted: 1')->assertSuccessful();
    $this->assertDatabaseMissing('characters', ['id' => $shadow]);
    $this->assertDatabaseMissing('guild_user_dkp_balances', ['shadow_character_id' => $shadow]);
    foreach ([$active, $owned, $inRoster, $this->characterId] as $id) {
        $this->assertDatabaseHas('characters', ['id' => $id]);
    }
    $this->artisan('community:prune-history')->expectsOutput('Archived shadows deleted: 0')->assertSuccessful();
})->with(['guild grant' => true, 'party grant' => false]);

it('cleans archived participants on manual report deletion and preserves other history by character ID', function () {
    $report = EventHistory::forceCreate(['guild_id' => $this->guildId, 'created_at' => now()]);
    $archive = $this->world + ['name' => 'Fox', 'shadow_guild_id' => $this->guildId, 'shadow_archived_at' => now()];
    $orphan = Character::create($archive);
    $logged = Character::create($archive);
    $inRaid = Character::create($archive);
    $inLedger = Character::create($archive);
    $outsideReport = Character::create($archive);
    foreach ([$orphan, $logged, $inRaid, $inLedger] as $participant) {
        $report->participants()->create(['character_id' => $participant->id]);
    }
    $log = ['guild_id' => $this->guildId, 'category' => 'members', 'description' => 'Member', 'created_at' => now()];
    DB::table('guild_activity_logs')->insert($log + [
        'action' => 'member.left', 'metadata' => json_encode(['character_id' => $logged->id]),
    ]);
    DB::table('guild_activity_logs')->insert($log + [
        'action' => 'raid.composition_updated', 'old_values' => json_encode(['slots' => [$inRaid->id => $orphan->id]]),
    ]);
    DB::table('guild_dkp_ledger_entries')->insert([
        'guild_id' => $this->guildId, 'shadow_character_id' => $inLedger->id, 'amount' => 5,
        'balance_after' => 5, 'source' => 'manual', 'occurred_at' => now(), 'created_at' => now(),
    ]);
    app(DeleteEventHistoryAction::class)($report);
    $this->assertDatabaseMissing('characters', ['id' => $orphan->id]);
    foreach ([$logged, $inRaid, $inLedger, $outsideReport] as $retained) {
        $this->assertDatabaseHas('characters', ['id' => $retained->id]);
    }

    $this->travel(1)->years();
    $this->artisan('guild-activity:prune-expired')->assertSuccessful();
    $this->artisan('community:prune-history')->expectsOutput('Archived shadows deleted: 4')->assertSuccessful();
});

it('expires reports and owned uploads without reversing DKP or deleting newer reports and their files', function () {
    $disk = Storage::disk('public');
    $balance = ['guild_id' => $this->guildId, 'user_id' => $this->userId];
    DB::table('guild_user_dkp_balances')->insert($balance + ['balance' => 20]);

    foreach ([$this->cutoff, $this->cutoff->addSecond()] as $index => $createdAt) {
        $report = DB::table('event_histories')->insertGetId([
            'guild_id' => $this->guildId,
            'occurred_at' => $this->cutoff->subYear(),
            'created_at' => $createdAt,
        ]);
        $reportIds[$index] = $report;
        $participant = DB::table('event_history_participants')->insertGetId([
            'event_history_id' => $report,
            'character_id' => $this->characterId,
        ]);
        $path = "event-history/{$report}/screenshots/shot.webp";
        $disk->put($path, 'image');
        $paths[$index] = $path;
        DB::table('event_history_screenshots')->insert(['event_history_id' => $report, 'url' => '/storage/'.$path]);
        DB::table('guild_dkp_ledger_entries')->insert($balance + [
            'event_history_id' => $report,
            'event_history_participant_id' => $participant,
            'occurred_at' => $this->cutoff->subYear(),
            'created_at' => $createdAt,
            'amount' => 10,
            'balance_after' => 10 + 10 * $index,
            'source' => 'event',
        ]);
    }
    DB::table('event_history_screenshots')->insert([
        'event_history_id' => $reportIds[0],
        'url' => 'https://example.org/storage/'.$paths[1],
    ]);

    $this->artisan('community:prune-history --dry-run')
        ->expectsOutput('event_histories: 1')
        ->expectsOutput('guild_dkp_ledger_entries: 0')
        ->assertSuccessful();
    $disk->assertExists($paths);
    $this->assertDatabaseCount('event_histories', 2);
    $this->assertDatabaseEmpty('expired_event_files');

    $this->artisan('community:prune-history')->assertSuccessful();
    $this->artisan('community:prune-history')->assertSuccessful();
    $disk->assertMissing($paths[0]);
    $disk->assertExists($paths[1]);
    $this->assertDatabaseMissing('event_histories', ['id' => $reportIds[0]]);
    $this->assertDatabaseHas('event_histories', ['id' => $reportIds[1]]);
    foreach (['event_history_screenshots', 'event_history_participants'] as $table) {
        expect(DB::table($table)->pluck('event_history_id')->all())->toBe([$reportIds[1]]);
    }
    $this->assertDatabaseCount('guild_dkp_ledger_entries', 2);
    $this->assertDatabaseHas('guild_dkp_ledger_entries', ['event_history_id' => null, 'event_history_participant_id' => null, 'amount' => 10]);
    $this->travelTo($this->cutoff->addYear());
    $this->artisan('community:prune-history --dry-run')->expectsOutput('guild_dkp_ledger_entries: 1')->assertSuccessful();
    $this->artisan('community:prune-history')->assertSuccessful();
    $this->assertDatabaseCount('guild_dkp_ledger_entries', 1);
    $this->assertDatabaseHas('guild_dkp_ledger_entries', ['event_history_id' => null, 'balance_after' => 20]);
    $this->assertDatabaseHas('guild_user_dkp_balances', $balance + ['balance' => 20]);
    $this->assertDatabaseEmpty('expired_event_files');
});

it('rejects an edit opened before expiry without recreating report attachments', function () {
    $report = EventHistory::forceCreate(['guild_id' => $this->guildId, 'created_at' => $this->cutoff]);
    $this->artisan('community:prune-history')->assertSuccessful();

    expect(fn () => app(UpdateEventHistoryAction::class)($report, [
        'screenshots' => [['url' => 'https://example.org/shot.png']],
    ]))->toThrow(ModelNotFoundException::class);
    $this->assertDatabaseEmpty('event_history_screenshots');
});

it('retries file cleanup after storage recovers even though the report has already expired', function () {
    $id = DB::table('event_histories')->insertGetId(['guild_id' => $this->guildId, 'created_at' => $this->cutoff]);
    $disk = Storage::disk('public');
    $path = "event-history/{$id}/screenshots/example.webp";
    $disk->put($path, 'file');
    $unavailable = Mockery::mock(Filesystem::class);
    $unavailable->expects('deleteDirectory')->with("event-history/{$id}")->andReturnFalse();
    Storage::shouldReceive('disk')->with('public')->twice()->andReturn($unavailable, $disk);

    $this->artisan('community:prune-history')->assertExitCode(1);
    $this->assertDatabaseMissing('event_histories', ['id' => $id]);
    $this->assertDatabaseHas('expired_event_files', ['event_history_id' => $id]);
    $disk->assertExists($path);

    $this->artisan('community:prune-history')->assertSuccessful();
    $this->assertDatabaseEmpty('expired_event_files');
    $disk->assertMissing($path);
});

it('retries cleanup of manually deleted reports and preserves files belonging to other reports', function () {
    $report = EventHistory::forceCreate(['guild_id' => $this->guildId, 'created_at' => now()]);
    $other = EventHistory::forceCreate(['guild_id' => $this->guildId, 'created_at' => now()]);
    $ownedPath = "event-history/{$report->id}/screenshots/owned.webp";
    $otherPath = "event-history/{$other->id}/screenshots/other.webp";
    $disk = Storage::disk('public');
    $disk->put($ownedPath, 'owned file');
    $disk->put($otherPath, 'other file');
    $report->screenshots()->create(['url' => $disk->url($otherPath)]);
    $unavailable = Mockery::mock(Filesystem::class);
    $unavailable->expects('deleteDirectory')->with("event-history/{$report->id}")->andReturnFalse();
    Storage::shouldReceive('disk')->with('public')->twice()->andReturn($unavailable, $disk);

    app(DeleteEventHistoryAction::class)($report);
    $this->assertDatabaseMissing('event_histories', ['id' => $report->id]);
    $this->assertDatabaseHas('expired_event_files', ['event_history_id' => $report->id]);
    $this->artisan('community:prune-history')->assertSuccessful();
    $disk->assertMissing($ownedPath);
    $disk->assertExists($otherPath);
    $this->assertDatabaseEmpty('expired_event_files');
});

it('removes only the report’s own screenshot when editing attachments', function () {
    $report = EventHistory::forceCreate(['guild_id' => $this->guildId]);
    $other = EventHistory::forceCreate(['guild_id' => $this->guildId]);
    $disk = Storage::disk('public');
    $ownedPath = "event-history/{$report->id}/screenshots/owned.webp";
    $otherPath = "event-history/{$other->id}/screenshots/other.webp";
    foreach ([$ownedPath, $otherPath] as $path) {
        $disk->put($path, 'image');
        $report->screenshots()->create(['url' => url($disk->url($path))]);
    }

    app(UpdateEventHistoryAction::class)($report, ['screenshots' => []]);
    $disk->assertMissing($ownedPath);
    $disk->assertExists($otherPath);
});

it('keeps active and recently closed auctions and current stock', function () {
    $guild = ['guild_id' => $this->guildId];
    $item = DB::table('guild_bank_items')->insertGetId($guild + ['name' => 'Item', 'quantity' => 8]);
    $lotData = $guild + ['guild_bank_item_id' => $item, 'ends_at' => $this->cutoff];
    $cases = [
        ['closed', $this->cutoff, now(), false],
        ['cancelled', null, $this->cutoff, false],
        ['closed', $this->cutoff->addSecond(), now(), true],
        ['active', null, $this->cutoff, true],
    ];
    $kept = [];
    foreach ($cases as [$status, $closedAt, $updatedAt, $keep]) {
        $lot = DB::table('guild_auction_lots')->insertGetId($lotData + [
            'status' => $status, 'created_at' => $this->cutoff->subMonth(), 'closed_at' => $closedAt, 'updated_at' => $updatedAt,
        ]);
        DB::table('guild_auction_bids')->insert($guild + ['guild_auction_lot_id' => $lot, 'user_id' => $this->userId, 'amount' => 5]);
        if ($keep) {
            $kept[] = $lot;
        }
    }
    $this->artisan('community:prune-history')->assertSuccessful();
    expect(DB::table('guild_auction_lots')->orderBy('id')->pluck('id')->all())->toBe($kept)
        ->and(DB::table('guild_auction_bids')->orderBy('id')->pluck('guild_auction_lot_id')->all())->toBe($kept);
    $this->assertDatabaseHas('guild_bank_items', ['id' => $item, 'quantity' => 8]);
});

it('retains guild grants and their refundable charges for a year from recording', function () {
    $guild = ['guild_id' => $this->guildId];
    $item = DB::table('guild_bank_items')->insertGetId($guild + ['name' => 'Item', 'quantity' => 8]);
    $account = $guild + ['user_id' => $this->userId];
    DB::table('guild_user_dkp_balances')->insert($account + ['balance' => 40]);
    $yearAgo = now()->toImmutable()->subYearNoOverflow();

    foreach ([$yearAgo, $yearAgo->addSecond(), $this->cutoff] as $createdAt) {
        $grantId = DB::table('guild_bank_item_grants')->insertGetId($guild + [
            'guild_bank_item_id' => $item,
            'received_by_character_id' => $this->characterId,
            'reason' => 'Raid',
            'dkp_charged' => 5,
            'granted_at' => $yearAgo->subMonth(),
            'created_at' => $createdAt,
        ]);
        DB::table('guild_dkp_ledger_entries')->insert($account + [
            'guild_bank_item_grant_id' => $grantId, 'occurred_at' => $createdAt,
            'created_at' => $createdAt, 'amount' => -5, 'balance_after' => 40, 'source' => 'bank_grant',
        ]);
        $ids[] = $grantId;
    }

    $this->artisan('community:prune-history --dry-run')
        ->expectsOutput('guild_bank_item_grants: 1')
        ->expectsOutput('guild_dkp_ledger_entries: 1')
        ->assertSuccessful();
    $this->assertDatabaseCount('guild_bank_item_grants', 3);
    $this->artisan('community:prune-history')->assertSuccessful();
    expect(DB::table('guild_bank_item_grants')->orderBy('id')->pluck('id')->all())->toBe([$ids[1], $ids[2]])
        ->and(DB::table('guild_dkp_ledger_entries')->orderBy('id')->pluck('guild_bank_item_grant_id')->all())->toBe([$ids[1], $ids[2]]);
    $this->assertDatabaseHas('guild_bank_items', ['id' => $item, 'quantity' => 8]);
    $this->assertDatabaseHas('guild_user_dkp_balances', $account + ['balance' => 40]);

    app(RevokeGuildBankItemGrantAction::class)(Guild::findOrFail($this->guildId), GuildBankItemGrant::findOrFail($ids[1]));
    $this->assertDatabaseHas('guild_bank_items', ['id' => $item, 'quantity' => 9]);
    $this->assertDatabaseHas('guild_user_dkp_balances', $account + ['balance' => 45]);
    $this->assertDatabaseMissing('guild_bank_item_grants', ['id' => $ids[1]]);
});

it('keeps ongoing events and series until three months after the final event can end', function () {
    $old = $this->cutoff->subYear();
    $recent = $this->cutoff->addSecond();
    $cases = [
        [null, $this->cutoff, null, null, false],
        ['once', $old, $this->cutoff, null, false],
        ['once', $old, $recent, null, true],
        [null, now()->addDay(), null, null, true],
        ['daily', $old, null, null, true],
        ['weekly', $old, null, $recent, true],
        ['daily', $old, $old->addDay(), $this->cutoff->subDay(), false],
        ['daily', $old, $old->addDay(), $this->cutoff, true],
    ];
    $kept = [];
    foreach ($cases as [$recurrence, $start, $end, $last, $keep]) {
        $id = DB::table('events')->insertGetId([
            'guild_id' => $this->guildId, 'title' => 'Event', 'starts_at' => $start, 'ends_at' => $end,
            'recurrence' => $recurrence, 'recurrence_ends_at' => $last, 'created_at' => $old,
        ]);
        if ($keep) {
            $kept[] = $id;
        }
    }
    $this->artisan('community:prune-history --dry-run')->expectsOutput('Recurring events: 1')->assertSuccessful();
    $this->assertDatabaseCount('events', count($cases));
    $this->artisan('community:prune-history')->assertSuccessful();
    expect(DB::table('events')->orderBy('id')->pluck('id')->all())->toBe($kept);
});

it('expires CP history, message receipts and click logs while keeping the party, members and stock', function () {
    $character = $this->characterId;
    $party = DB::table('constant_parties')->insertGetId($this->world + [
        'leader_character_id' => $character, 'created_by_user_id' => $this->userId, 'name' => 'CP',
    ]);
    $context = ['constant_party_id' => $party];
    DB::table('constant_party_members')->insert($context + ['character_id' => $character]);
    $item = DB::table('constant_party_storage_items')->insertGetId($context + [
        'name' => 'Item', 'quantity' => 3, 'created_by_character_id' => $character,
    ]);
    $kept = [];
    foreach ([$this->cutoff, $this->cutoff->addSecond()] as $index => $date) {
        $recipient = Character::create($this->world + ['name' => 'Former '.$index])->id;
        $rows = [
            'constant_party_chat_messages' => $context + ['character_id' => $character, 'body' => 'Message', 'deleted_at' => $index ? null : now()],
            'constant_party_invitations' => $context + ['invited_character_id' => $recipient, 'invited_by_character_id' => $character],
            'constant_party_former_members' => $context + ['character_id' => $recipient, 'left_at' => $date],
            'constant_party_storage_logs' => $context + ['action' => 'quantity_changed', 'item_name' => 'Item', 'actor_character_name' => 'Member'],
            'landing_cta_clicks' => ['button' => 'start'],
        ];
        foreach ($rows as $table => $data) {
            $id = DB::table($table)->insertGetId($data + ['created_at' => $date]);
            if ($table === 'constant_party_chat_messages') {
                DB::table('constant_party_chat_message_receipts')->insert(['message_id' => $id, 'character_id' => $character]);
            }
            if ($index === 1) {
                $kept[$table] = $id;
            }
        }
    }

    $this->artisan('community:prune-history')->assertSuccessful();
    foreach ($kept as $table => $id) {
        expect(DB::table($table)->pluck('id')->all())->toBe([$id]);
    }
    expect(DB::table('constant_party_chat_message_receipts')->pluck('message_id')->all())->toBe([$kept['constant_party_chat_messages']]);
    $this->assertDatabaseHas('constant_parties', ['id' => $party]);
    $this->assertDatabaseHas('constant_party_members', $context + ['character_id' => $character]);
    $this->assertDatabaseHas('constant_party_storage_items', ['id' => $item, 'quantity' => 3]);
});

it('keeps party grants and their grant and revocation logs for a calendar year', function () {
    $this->travelTo(Carbon::parse('2028-02-29 12:00:00'));
    $yearAgo = Carbon::parse('2027-02-28 12:00:00')->toImmutable();
    $party = DB::table('constant_parties')->insertGetId($this->world + [
        'leader_character_id' => $this->characterId, 'created_by_user_id' => $this->userId, 'name' => 'CP',
    ]);
    $context = ['constant_party_id' => $party];
    $item = DB::table('constant_party_storage_items')->insertGetId($context + [
        'name' => 'Item', 'quantity' => 3, 'created_by_character_id' => $this->characterId,
    ]);
    $keptLogs = [];
    foreach ([$yearAgo, $yearAgo->addSecond(), now()->subMonthsNoOverflow(3)] as $date) {
        $grant = DB::table('constant_party_storage_item_grants')->insertGetId($context + [
            'item_id' => $item, 'received_by_character_id' => $this->characterId,
            'granted_by_character_id' => $this->characterId, 'created_at' => $date,
        ]);
        $grantIds[] = $grant;
        foreach (['item_granted', 'grant_revoked', 'quantity_changed'] as $action) {
            $id = DB::table('constant_party_storage_logs')->insertGetId($context + [
                'action' => $action, 'item_name' => 'Item', 'actor_character_name' => 'Member', 'created_at' => $date,
            ]);
            if ($date->gt($yearAgo) && $action !== 'quantity_changed') {
                $keptLogs[] = $id;
            }
        }
    }
    $this->artisan('community:prune-history --dry-run')
        ->expectsOutput('constant_party_storage_item_grants: 1')
        ->expectsOutput('constant_party_storage_logs: 5')
        ->assertSuccessful();
    $this->assertDatabaseCount('constant_party_storage_logs', 9);
    $this->artisan('community:prune-history')->assertSuccessful();
    expect(DB::table('constant_party_storage_item_grants')->orderBy('id')->pluck('id')->all())->toBe([$grantIds[1], $grantIds[2]])
        ->and(DB::table('constant_party_storage_logs')->orderBy('id')->pluck('id')->all())->toBe($keptLogs);
    $this->assertDatabaseHas('constant_party_storage_items', ['id' => $item, 'quantity' => 3]);
});
