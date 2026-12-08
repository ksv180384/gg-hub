<?php

use Domains\Access\Models\PermissionGroup;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

uses(RefreshDatabase::class);

it('keeps the latest authenticated visit after logout independently of session storage', function () {
    $login = Carbon::parse('2026-12-01 09:30:01', 'UTC');
    $this->travelTo($login);
    $user = User::factory()->create();

    $this->postJson('/api/v1/login', [
        'email' => $user->email,
        'password' => 'password',
    ])->assertOk();
    expect($user->fresh()->last_activity_at)->toBe($login->timestamp);

    $this->travelTo($login->copy()->addSeconds(20));
    $this->getJson('/api/v1/user')->assertOk()->assertJsonPath('user.id', $user->id);
    expect($user->fresh()->last_activity_at)->toBe($login->timestamp);

    $visit = $login->copy()->addHours(2);
    $this->travelTo($visit);
    $this->getJson('/api/v1/user')->assertOk()->assertJsonPath('user.id', $user->id);
    $this->postJson('/api/v1/logout')->assertSuccessful();

    $this->travelTo($visit->copy()->addDay());
    $this->getJson('/api/v1/user')->assertOk()->assertJsonPath('user', null);
    expect($user->fresh()->last_activity_at)->toBe($visit->timestamp);
});

it('shows known visits and counts only each user’s own characters in the admin list', function () {
    $owner = User::factory()->create(['name' => 'A', 'last_activity_at' => 1800000000]);
    $firstLogin = now()->subMonth()->startOfMinute();
    $returning = User::factory()->create(['name' => 'B', 'first_login_at' => $firstLogin]);
    User::factory()->create(['name' => 'C']);
    $admin = User::factory()->create(['name' => 'D']);
    $game = Game::create(['name' => 'Game', 'slug' => 'game']);
    $localization = Localization::create(['game_id' => $game->id, 'name' => 'Russia', 'code' => 'ru']);
    $server = Server::create(['game_id' => $game->id, 'localization_id' => $localization->id, 'name' => 'Server', 'slug' => 'server']);
    $world = ['game_id' => $game->id, 'localization_id' => $localization->id, 'server_id' => $server->id];
    $owner->characters()->create($world + ['name' => 'First']);
    $owner->characters()->create($world + ['name' => 'Second']);
    $returning->characters()->create($world + ['name' => 'Third']);

    $url = 'http://admin.gg-hub.local/api/v1/users';
    $this->getJson($url)->assertUnauthorized();
    $this->actingAs($admin)->getJson($url)->assertForbidden();

    $group = PermissionGroup::create(['name' => 'Administration']);
    $permission = $group->permissions()->create(['name' => 'Administration', 'slug' => 'admnistrirovanie']);
    $admin->directPermissions()->attach($permission);
    $lastVisit = Carbon::createFromTimestampUTC(1800000000)->toIso8601String();

    $this->actingAs($admin)->getJson($url)
        ->assertOk()
        ->assertJsonPath('data.0.id', $owner->id)
        ->assertJsonPath('data.0.characters_count', 2)
        ->assertJsonMissingPath('data.0.characters')
        ->assertJsonPath('data.0.last_activity_at', $lastVisit)
        ->assertJsonPath('data.1.characters_count', 1)
        ->assertJsonPath('data.1.last_activity_at', $firstLogin->toIso8601String())
        ->assertJsonPath('data.2.characters_count', 0)
        ->assertJsonPath('data.2.last_activity_at', null);

    $this->getJson($url.'/'.$owner->id)->assertOk()
        ->assertJsonPath('data.last_activity_at', $lastVisit)
        ->assertJsonCount(2, 'data.characters');
});

it('backfills the latest surviving session for each user', function () {
    $owner = User::factory()->create();
    $other = User::factory()->create();
    $migration = require database_path('migrations/2026_12_08_170000_add_last_activity_at_to_users.php');
    $migration->down();

    DB::table('sessions')->insert([
        ['id' => 'old', 'user_id' => $owner->id, 'payload' => '', 'last_activity' => 1700000000],
        ['id' => 'new', 'user_id' => $owner->id, 'payload' => '', 'last_activity' => 1800000000],
        ['id' => 'guest', 'user_id' => null, 'payload' => '', 'last_activity' => 1900000000],
    ]);
    $migration->up();
    DB::table('sessions')->delete();

    expect($owner->fresh()->last_activity_at)->toBe(1800000000)
        ->and($other->fresh()->last_activity_at)->toBeNull();
});
