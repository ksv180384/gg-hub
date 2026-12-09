<?php

use Domains\Access\Enums\PermissionScope;
use Domains\Access\Models\Permission;
use Domains\Access\Models\PermissionGroup;
use Domains\Character\Models\Character;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Guild\Models\Guild;
use Domains\User\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\Support\ShadowRaceRequests;
use Tests\TestCase;

uses(TestCase::class);

it('serializes competing claims and enforces unique real names when both registrations pass validation', function () {
    if (! env('SHADOW_CONCURRENCY_DATABASE')) {
        $this->markTestSkipped('Select a disposable migrated MariaDB with SHADOW_CONCURRENCY_DATABASE.');
    }
    ShadowRaceRequests::checkDatabase();
    Http::fake();
    $suffix = bin2hex(random_bytes(6));
    $officer = User::factory()->create(['name' => 'race-leader-'.$suffix]);
    $players = User::factory()->count(2)->create();
    $game = Game::create(['name' => 'Race '.$suffix, 'slug' => 'race-'.$suffix]);
    try {
        $loc = Localization::create(['game_id' => $game->id, 'name' => 'Русский', 'code' => 'ru']);
        $server = Server::create(['game_id' => $game->id, 'localization_id' => $loc->id, 'name' => 'Race', 'slug' => 'race', 'is_active' => true]);
        $world = ['game_id' => $game->id, 'localization_id' => $loc->id, 'server_id' => $server->id];
        $leader = Character::create($world + ['name' => 'Leader', 'user_id' => $officer->id]);
        $guild = Guild::create($world + [
            'name' => 'Race '.$suffix, 'slug' => 'race-'.$suffix, 'owner_id' => $officer->id, 'leader_character_id' => $leader->id,
        ]);
        $guild->members()->create(['character_id' => $leader->id]);
        $shadow = Character::create($world + ['name' => 'Лиса', 'shadow_guild_id' => $guild->id]);
        $guild->members()->create(['character_id' => $shadow->id]);
        $group = PermissionGroup::firstOrCreate(['scope' => PermissionScope::Guild, 'slug' => 'members'], ['name' => 'Состав']);
        Permission::firstOrCreate(['scope' => PermissionScope::Guild, 'slug' => 'link-shadow-members'], [
            'permission_group_id' => $group->id, 'name' => 'Привязка',
        ]);

        $path = $this->actingAs($officer)->postJson("/api/v1/guilds/{$guild->id}/shadow-members/{$shadow->id}/claim-link")
            ->assertCreated()->json('path');
        $claimPath = "/api/v1/shadow-claims/{$shadow->id}";
        $token = parse_url($path, PHP_URL_FRAGMENT);
        $version = $this->actingAs($players->first())->postJson($claimPath.'/preview', ['token' => $token])
            ->assertOk()->json('version');
        $claims = ShadowRaceRequests::pair($claimPath.'/confirm', [
            'token' => $token, 'version' => $version, 'confirmed' => true, 'operation_id' => bin2hex(random_bytes(16)),
        ], $players->modelKeys());
        sort($claims);
        expect($claims)->toBe([200, 410]);
        $this->assertDatabaseMissing('characters', ['id' => $shadow->id]);
        $winner = Character::where('server_id', $server->id)->where('name', $shadow->name)->sole()->user_id;
        expect($players->modelKeys())->toContain($winner);
        expect(DB::table('guild_shadow_claims')->where('character_id', $shadow->id)->count())->toBe(1);
        expect(DB::table('guild_shadow_claim_links')->where('character_id', $shadow->id)->exists())->toBeFalse();

        $profile = $world + ['name' => 'Рысь'];
        $registrations = ShadowRaceRequests::pair('/api/v1/characters', $profile, $players->modelKeys());
        sort($registrations);
        expect($registrations)->toBe([201, 409]);
        expect(Character::where('server_id', $server->id)->where('name', 'Рысь')->count())->toBe(1);
    } finally {
        $game->delete();
        User::whereKey([...$players->modelKeys(), $officer->id])->delete();
    }
});
