<?php

use Domains\Character\Models\Character;
use Domains\ConstantParty\Models\ConstantParty;
use Domains\ConstantParty\Models\ConstantPartyStorageItem;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Guild\Models\Guild;
use Domains\Notification\Models\Notification;
use Domains\User\Models\User;
use Illuminate\Support\Facades\Http;
use Tests\Support\ShadowRaceRequests;
use Tests\TestCase;

uses(TestCase::class);

it('creates independent cards when two leaders use the same name at the same time', function () {
    if (! env('SHADOW_CONCURRENCY_DATABASE')) {
        $this->markTestSkipped('Select a disposable migrated MariaDB with SHADOW_CONCURRENCY_DATABASE.');
    }
    ShadowRaceRequests::checkDatabase();
    Http::fake();
    $leaders = User::factory()->count(2)->create();
    $game = Game::create(['name' => 'Party race', 'slug' => 'race-'.bin2hex(random_bytes(6))]);
    try {
        $loc = Localization::create(['game_id' => $game->id, 'name' => 'English', 'code' => 'en']);
        $world = ['game_id' => $game->id, 'localization_id' => $loc->id];
        $world['server_id'] = Server::create($world + ['name' => 'Fen', 'slug' => 'fen', 'is_active' => true])->id;
        $guild = null;
        $requests = [];
        foreach ($leaders as $leader) {
            $actor = Character::create($world + ['user_id' => $leader->id, 'name' => 'Leader '.$leader->id]);
            if (! $guild) {
                $guild = Guild::create($world + ['name' => 'North', 'slug' => 'north', 'owner_id' => $leader->id, 'leader_character_id' => $actor->id]);
                $shadow = Character::create($world + ['name' => 'Guest', 'shadow_guild_id' => $guild->id]);
                $guild->members()->create(['character_id' => $shadow->id]);
            }
            $guild->members()->create(['character_id' => $actor->id]);
            $partyId = $this->actingAs($leader)->postJson('/api/v1/constant-parties', [
                'game_id' => $game->id, 'leader_character_id' => $actor->id, 'name' => 'Party '.$actor->id,
            ])->assertCreated()->json('data.id');
            $requests[] = ["/api/v1/constant-parties/{$partyId}/shadow-members", ['name' => $shadow->name], $leader->id];
        }
        $responses = ShadowRaceRequests::parallel($requests);
        sort($responses);
        expect($responses)->toBe([201, 201])
            ->and(Character::where('server_id', $world['server_id'])->where('name', $shadow->name)->whereNotNull('shadow_party_id')->distinct()->count('shadow_party_id'))->toBe(2)
            ->and($shadow->constantPartyMemberships()->count())->toBe(0)
            ->and($guild->members()->where('character_id', $shadow->id)->count())->toBe(1);
    } finally {
        $game->delete();
        User::whereKey($leaders->modelKeys())->delete();
    }
});

it('preserves one actual grant when the recipient is claimed during the grant transaction', function () {
    if (! env('SHADOW_CONCURRENCY_DATABASE')) {
        $this->markTestSkipped('Select a disposable migrated MariaDB with SHADOW_CONCURRENCY_DATABASE.');
    }
    ShadowRaceRequests::checkDatabase();
    Http::fake();
    $leader = User::factory()->create();
    $player = User::factory()->create();
    $game = Game::create(['name' => 'Race', 'slug' => 'race-'.bin2hex(random_bytes(6))]);
    try {
        $loc = Localization::create(['game_id' => $game->id, 'name' => 'English', 'code' => 'en']);
        $world = ['game_id' => $game->id, 'localization_id' => $loc->id];
        $server = Server::create($world + ['name' => 'Race', 'slug' => 'race', 'is_active' => true]);
        $world['server_id'] = $server->id;
        $actor = Character::create($world + ['user_id' => $leader->id, 'name' => 'Leader']);
        $target = Character::create($world + ['user_id' => $player->id, 'name' => 'Player']);
        $id = $this->actingAs($leader)->postJson('/api/v1/constant-parties', [
            'game_id' => $game->id, 'leader_character_id' => $actor->id, 'name' => 'Race',
        ])->assertCreated()->json('data.id');
        $url = "/api/v1/constant-parties/{$id}";
        $shadow = $this->postJson($url.'/shadow-members', ['name' => 'Guest'])->assertCreated()->json('data.character_id');
        $this->postJson("{$url}/shadow-members/{$shadow}/link", ['character_id' => $target->id])->assertCreated();
        $token = parse_url(Notification::where('user_id', $player->id)->latest('id')->value('link'), PHP_URL_FRAGMENT);
        $claim = "/api/v1/party-claims/{$shadow}";
        $version = $this->actingAs($player)->postJson($claim.'/preview', ['token' => $token])->assertOk()->json('version');
        $item = ConstantPartyStorageItem::create([
            'constant_party_id' => $id, 'created_by_character_id' => $actor->id, 'name' => 'Bow', 'quantity' => 5,
        ]);
        expect(ShadowRaceRequests::parallel([
            [$claim.'/confirm', ['version' => $version, 'token' => $token], $player->id],
            [$url.'/storage/grants', ['item_id' => $item->id, 'quantity' => 2,
                'received_by_character_id' => $shadow, 'granted_by_character_id' => $actor->id], $leader->id],
        ]))->toBe([200, 201]);
        expect($item->fresh()->quantity)->toBe(3)
            ->and(ConstantParty::findOrFail($id)->members()->count())->toBe(2);
        $this->getJson("{$url}/storage/characters/{$target->id}/grants")->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.quantity', 2);
    } finally {
        $game->delete();
        User::whereKey([$leader->id, $player->id])->delete();
    }
});
