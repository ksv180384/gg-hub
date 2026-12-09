<?php

use Domains\Access\Enums\PermissionScope;
use Domains\Access\Models\Permission;
use Domains\Access\Models\PermissionGroup;
use Domains\Character\Models\Character;
use Domains\ConstantParty\Models\ConstantParty;
use Domains\Game\Models\Game;
use Domains\Game\Models\GameClass;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Guild\Models\Guild;
use Domains\Notification\Models\Notification as PlayerNotification;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\URL;

uses(RefreshDatabase::class);

beforeEach(function () {
    Http::fake();
    $this->officer = User::factory()->create();
    $this->player = User::factory()->create();
    $game = Game::create(['name' => 'Game', 'slug' => 'game', 'max_classes_per_character' => 1]);
    $loc = Localization::create(['game_id' => $game->id, 'name' => 'Русский', 'code' => 'ru']);
    $server = Server::create(['game_id' => $game->id, 'localization_id' => $loc->id, 'name' => 'Fen', 'slug' => 'fen', 'is_active' => true]);
    $world = ['game_id' => $game->id, 'localization_id' => $loc->id, 'server_id' => $server->id];
    $leader = Character::create($world + ['name' => 'Leader', 'user_id' => $this->officer->id]);
    $this->guild = Guild::create($world + [
        'name' => 'North', 'slug' => 'north', 'owner_id' => $this->officer->id, 'leader_character_id' => $leader->id,
    ]);
    $this->guild->members()->create(['character_id' => $leader->id, 'joined_at' => now()]);
    $this->shadow = new Character($world + ['name' => 'Fennec']);
    $this->shadow->forceFill(['shadow_guild_id' => $this->guild->id])->save();
    $this->guild->members()->create(['character_id' => $this->shadow->id, 'joined_at' => now()->subMonth()]);
    $this->class = GameClass::create(['game_id' => $game->id, 'name' => 'Mage', 'slug' => 'mage']);
    $group = PermissionGroup::firstOrCreate(['scope' => PermissionScope::Guild, 'slug' => 'members'], ['name' => 'Состав']);
    Permission::firstOrCreate(['scope' => PermissionScope::Guild, 'slug' => 'link-shadow-members'],
        ['permission_group_id' => $group->id, 'name' => 'Привязка']);
    $this->officerPath = "/api/v1/guilds/{$this->guild->id}/shadow-members/{$this->shadow->id}/claim-link";
    $this->claimPath = "/api/v1/shadow-claims/{$this->shadow->id}";
    $this->issue = function (array $data = []) {
        $path = $this->actingAs($this->officer)->postJson($this->officerPath, $data)->assertCreated()->json('path');

        return parse_url($path, PHP_URL_FRAGMENT);
    };
});

it('sends a personal request for a different nickname and transfers the reviewed history to its owner', function () {
    $world = $this->shadow->only('server_id', 'localization_id', 'game_id');
    $sameName = Character::create($world + ['user_id' => $this->officer->id, 'name' => $this->shadow->name]);
    $target = Character::create($world + ['user_id' => $this->player->id, 'name' => 'Northwind']);
    $member = $this->guild->members()->create(['character_id' => $target->id, 'joined_at' => now(), 'dkp_coefficient' => 2]);
    $joined = $this->shadow->guildMember->joined_at;
    $historyId = DB::table('event_histories')->insertGetId(['guild_id' => $this->guild->id, 'created_at' => now()]);
    DB::table('event_history_participants')->insert(['event_history_id' => $historyId, 'character_id' => $this->shadow->id]);
    $this->actingAs($this->officer)->getJson($this->officerPath.'/candidates?query=wind')
        ->assertOk()->assertExactJson(['data' => [['id' => $target->id, 'name' => 'Northwind']]]);
    $selection = ['target_character_id' => $target->id];
    $revision = $this->getJson($this->officerPath.'?'.http_build_query($selection))->assertOk()
        ->assertJsonStructure(['conflicts' => ['coefficient']])->json('conflicts_version');
    $this->postJson($this->officerPath, $selection)->assertUnprocessable();
    $this->postJson($this->officerPath, $selection + [
        'conflicts_version' => $revision, 'resolutions' => ['coefficient' => 'target'],
    ])->assertCreated()->assertJsonPath('path', null);
    $notification = PlayerNotification::where('user_id', $this->player->id)->latest('id')->firstOrFail();
    expect($notification->message)->toContain($this->guild->name, $this->shadow->name, $target->name);
    $this->getJson($this->officerPath)->assertOk()->assertJsonPath('requested_character_name', $target->name);
    $token = parse_url($notification->link, PHP_URL_FRAGMENT);
    Auth::logout();
    $this->postJson($this->claimPath.'/preview', ['token' => $token])->assertOk()
        ->assertJsonPath('personal', true)->assertJsonMissingPath('existing_character');
    $this->actingAs($this->officer);
    $this->postJson($this->claimPath.'/preview', ['token' => $token])->assertForbidden();
    $version = $this->actingAs($this->player)->postJson($this->claimPath.'/preview', ['token' => $token])
        ->assertOk()->assertJsonPath('existing_character.id', $target->id)->json('version');
    $confirm = ['token' => $token, 'version' => $version, 'confirmed' => true, 'operation_id' => str_repeat('f', 32)];
    $this->actingAs($this->officer)->putJson($this->claimPath.'/draft', $confirm)->assertForbidden();
    $this->postJson($this->claimPath.'/confirm', $confirm)->assertForbidden();
    $this->assertDatabaseHas('characters', ['id' => $this->shadow->id]);
    $this->actingAs($this->player)->postJson($this->claimPath.'/confirm', $confirm)->assertOk()->assertJsonPath('character_id', $target->id);
    $this->postJson($this->claimPath.'/confirm', $confirm)->assertOk()->assertJsonPath('character_id', $target->id);
    $this->assertDatabaseMissing('characters', ['id' => $this->shadow->id]);
    $this->assertDatabaseHas('guild_members', ['id' => $member->id, 'character_id' => $target->id, 'joined_at' => $joined, 'dkp_coefficient' => 2]);
    $this->assertDatabaseHas('event_history_participants', ['event_history_id' => $historyId, 'character_id' => $target->id]);
    $this->assertDatabaseMissing('guild_members', ['character_id' => $sameName->id]);
    expect($target->fresh()->name)->toBe('Northwind');
});

it('limits personal claim searches and direct selection to eligible characters', function () {
    $world = $this->shadow->only('server_id', 'localization_id', 'game_id');
    $owner = User::factory()->create();
    $banned = User::factory()->create(['banned_at' => now()]);
    $otherGuild = Guild::create($world + ['owner_id' => $owner->id, 'name' => 'Other', 'slug' => 'other']);
    $otherMember = Character::create($world + ['user_id' => $owner->id, 'name' => 'Fox Guild']);
    $otherGuild->members()->create(['character_id' => $otherMember->id]);
    $server = Server::create($world + ['name' => 'Second', 'slug' => 'second', 'is_active' => true]);
    $remote = Character::create(['server_id' => $server->id] + $world + ['user_id' => $owner->id, 'name' => 'Fox Remote']);
    $blocked = Character::create($world + ['user_id' => $banned->id, 'name' => 'Fox Banned']);
    $allowed = Character::create($world + ['user_id' => $owner->id, 'name' => 'Fox Player']);
    $another = Character::create($world + ['user_id' => $this->player->id, 'name' => 'Fox Archer']);
    $search = $this->officerPath.'/candidates?query=Fox';
    $this->actingAs($owner)->getJson($search)->assertNotFound();
    $this->guild->members()->create(['character_id' => $another->id]);
    $this->actingAs($this->player)->getJson($search)->assertForbidden();
    $this->postJson($this->officerPath, ['target_character_id' => $allowed->id])->assertForbidden();
    $this->actingAs($this->officer)->getJson($search)->assertOk()->assertJsonCount(2, 'data')
        ->assertJsonPath('data.0.id', $another->id)->assertJsonPath('data.1.id', $allowed->id);
    $this->getJson($this->officerPath.'/candidates')->assertUnprocessable();
    $this->postJson($this->officerPath, ['target_character_id' => 'Fox'])->assertUnprocessable()->assertJsonValidationErrors('target_character_id');
    foreach ([$this->shadow, $remote, $otherMember, $blocked] as $unavailable) {
        $this->postJson($this->officerPath, ['target_character_id' => $unavailable->id])->assertNotFound();
    }
    $this->assertDatabaseCount('guild_shadow_claim_links', 0);
    $this->postJson($this->officerPath, ['target_character_id' => $allowed->id])->assertCreated();
    $token = parse_url(PlayerNotification::where('user_id', $owner->id)->latest('id')->value('link'), PHP_URL_FRAGMENT);
    $version = $this->actingAs($owner)->postJson($this->claimPath.'/preview', ['token' => $token])->assertOk()->json('version');
    $otherGuild->members()->create(['character_id' => $allowed->id]);
    $this->postJson($this->claimPath.'/confirm', [
        'token' => $token, 'version' => $version, 'confirmed' => true, 'operation_id' => str_repeat('1', 32),
    ])->assertGone();
    $this->assertDatabaseHas('guild_members', ['character_id' => $this->shadow->id]);
});

it('invalidates the personal token on replacement, revocation, expiry or target deletion', function (string $change) {
    $target = Character::create($this->shadow->only('server_id', 'localization_id', 'game_id') + [
        'user_id' => $this->player->id, 'name' => 'Northwind',
    ]);
    $this->actingAs($this->officer)->postJson($this->officerPath, ['target_character_id' => $target->id])->assertCreated();
    $token = parse_url(PlayerNotification::where('user_id', $this->player->id)->latest('id')->value('link'), PHP_URL_FRAGMENT);
    if ($change === 'replace') {
        $publicToken = ($this->issue)();
        $this->actingAs($this->player)->postJson($this->claimPath.'/preview', ['token' => $publicToken])
            ->assertOk()->assertJsonPath('existing_character', null);
    } elseif ($change === 'revoke') {
        $this->deleteJson($this->officerPath)->assertNoContent();
    } elseif ($change === 'delete') {
        $target->delete();
    } else {
        $this->travel(25)->hours();
    }
    $this->actingAs($this->player)->postJson($this->claimPath.'/preview', ['token' => $token])->assertGone();
    $this->assertDatabaseHas('characters', ['id' => $this->shadow->id, 'user_id' => null]);
})->with(['replace', 'revoke', 'delete', 'expire']);

it('preserves guest previews, saves a private draft, and confirms just once with a new player character', function () {
    $token = ($this->issue)();
    expect(DB::table('guild_shadow_claim_links')->value('token_hash'))->toBe(hash('sha256', $token));
    Auth::logout();
    $preview = ['token' => $token];
    $this->postJson($this->claimPath.'/preview', $preview)->assertOk()->assertJsonPath('name', 'Fennec')
        ->assertJsonMissingPath('profile')->assertJsonMissingPath('summary');
    $this->postJson($this->claimPath.'/confirm', $preview)->assertUnauthorized();
    $version = $this->actingAs($this->player)->postJson($this->claimPath.'/preview', $preview)
        ->assertOk()->json('version');
    $draft = $preview + ['version' => $version, 'game_class_ids' => [$this->class->id]];
    $this->putJson($this->claimPath.'/draft', $draft)->assertNoContent();
    $this->postJson($this->claimPath.'/confirm', $draft)->assertUnprocessable()->assertJsonValidationErrors('confirmed');
    expect($this->shadow->fresh()->user_id)->toBeNull();
    $this->actingAs(User::factory()->create())->postJson($this->claimPath.'/preview', $preview)
        ->assertOk()->assertJsonCount(0, 'profile.game_class_ids');
    $this->actingAs($this->player)->postJson($this->claimPath.'/preview', $preview)
        ->assertOk()->assertJsonPath('profile.game_class_ids', [$this->class->id]);
    $confirm = $preview + ['version' => $version, 'confirmed' => true, 'operation_id' => str_repeat('b', 32)];
    $targetId = $this->postJson($this->claimPath.'/confirm', $confirm)->assertOk()->json('character_id');
    $this->postJson($this->claimPath.'/confirm', $confirm)->assertOk()->assertJsonPath('character_id', $targetId);
    $real = $this->player->characters()->sole();
    expect($real->id)->toBe($targetId)->not->toBe($this->shadow->id)
        ->and($this->shadow->fresh())->toBeNull()
        ->and($real->is_main)->toBeTrue()
        ->and($real->gameClasses()->pluck('game_classes.id')->all())->toBe([$this->class->id]);
    $this->assertDatabaseCount('guild_shadow_claims', 1);
    $this->assertDatabaseCount('guild_shadow_claim_drafts', 0);
    $this->assertDatabaseCount('guild_shadow_claim_links', 0);
    $this->postJson($this->claimPath.'/confirm', array_replace($confirm, ['operation_id' => str_repeat('c', 32)]))->assertGone();
    $this->actingAs(User::factory()->create())->postJson($this->claimPath.'/confirm', $confirm)->assertGone();
});

it('preserves party membership and grants through guild confirmation of a shared character', function (string $mode) {
    $partyId = $this->actingAs($this->officer)->postJson('/api/v1/constant-parties', [
        'game_id' => $this->guild->game_id, 'leader_character_id' => $this->guild->leader_character_id, 'name' => 'Raiders',
    ])->assertCreated()->json('data.id');
    $party = '/api/v1/constant-parties/'.$partyId;
    $memberId = ConstantParty::findOrFail($partyId)->members()->create([
        'character_id' => $this->shadow->id, 'joined_at' => now(),
    ])->id;
    $item = $this->postJson($party.'/storage/items', [
        'name' => 'Blade', 'quantity' => 3, 'actor_character_id' => $this->guild->leader_character_id,
    ])->assertCreated()->json('data.id');
    $grant = $this->postJson($party.'/storage/grants', [
        'item_id' => $item, 'quantity' => 2, 'granted_by_character_id' => $this->guild->leader_character_id,
        'received_by_character_id' => $this->shadow->id,
    ])->assertCreated()->json('data.id');
    $target = $mode === 'new character' ? null : Character::create(
        $this->shadow->only('server_id', 'localization_id', 'game_id', 'name') + ['user_id' => $this->player->id]
    );
    if ($mode === 'former') {
        $this->deleteJson($party.'/members/'.$memberId)->assertNoContent();
    }
    if ($mode === 'other party') {
        $otherId = $this->actingAs($this->player)->postJson('/api/v1/constant-parties', [
            'game_id' => $target->game_id, 'leader_character_id' => $target->id, 'name' => 'Other',
        ])->assertCreated()->json('data.id');
        $this->actingAs($this->officer);
        $secondId = $this->postJson('/api/v1/constant-parties', [
            'game_id' => $this->guild->game_id, 'leader_character_id' => $this->guild->leader_character_id, 'name' => 'Reserve',
        ])->assertCreated()->json('data.id');
        ConstantParty::findOrFail($secondId)->members()->create(['character_id' => $this->shadow->id, 'joined_at' => now()]);
    }
    $token = ($this->issue)();
    $preview = $this->actingAs($this->player)->postJson($this->claimPath.'/preview', ['token' => $token])->assertOk();
    $confirm = $this->postJson($this->claimPath.'/confirm', [
        'token' => $token, 'version' => $preview->json('version') ?? str_repeat('0', 64), 'confirmed' => true, 'operation_id' => str_repeat('f', 32),
    ]);
    $confirm->assertOk();
    $target ??= $this->player->characters()->sole();
    $this->assertDatabaseMissing('characters', ['id' => $this->shadow->id]);
    if ($mode === 'other party') {
        $preview->assertJsonCount(2, 'summary.parties');
        $this->assertDatabaseHas('constant_party_members', ['constant_party_id' => $otherId, 'character_id' => $target->id, 'role' => 'leader']);
        $this->assertDatabaseHas('constant_party_members', ['constant_party_id' => $secondId, 'character_id' => $target->id, 'role' => 'member']);
    }
    $confirm->assertOk()->assertJsonPath('character_id', $target->id);
    $this->assertDatabaseHas($mode === 'former' ? 'constant_party_former_members' : 'constant_party_members', [
        'constant_party_id' => $partyId, 'character_id' => $target->id,
    ]);
    $this->actingAs($this->officer)->getJson($party.'/storage/characters/'.$target->id.'/grants')
        ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $grant);
})->with(['new character', 'existing', 'former', 'other party']);

it('expires at 24 hours, physically purges expired keys, and resumes the draft with a new key', function () {
    $this->freezeSecond();
    $token = ($this->issue)();
    $data = ['token' => $token];
    $version = $this->actingAs($this->player)->postJson($this->claimPath.'/preview', $data)->assertOk()->json('version');
    $this->putJson($this->claimPath.'/draft', $data + [
        'version' => $version, 'use_profile_avatar' => true,
    ])->assertNoContent();
    $this->travel(24)->hours();
    $this->postJson($this->claimPath.'/confirm', $data + ['version' => $version, 'confirmed' => true, 'operation_id' => str_repeat('b', 32)])->assertGone();
    $this->artisan('guilds:prune-shadow-links')->assertSuccessful();
    $this->assertDatabaseCount('guild_shadow_claim_links', 0);
    $next = ($this->issue)();
    $this->actingAs($this->player)->postJson($this->claimPath.'/preview', ['token' => $next])
        ->assertOk()->assertJsonPath('profile.use_profile_avatar', true);
    $another = ($this->issue)();
    $this->postJson($this->claimPath.'/preview', ['token' => $next])->assertGone();
    $this->deleteJson($this->officerPath)->assertNoContent();
    $this->postJson($this->claimPath.'/preview', ['token' => $another])->assertGone();
});

it('enforces guild boundaries and officer permissions on link management', function () {
    $this->actingAs($this->player)->postJson($this->officerPath)->assertNotFound();
    $member = Character::create($this->shadow->only('server_id', 'game_id', 'localization_id') + [
        'name' => 'Member', 'user_id' => $this->player->id,
    ]);
    $this->guild->members()->create(['character_id' => $member->id]);
    $this->postJson($this->officerPath)->assertForbidden();
    $this->deleteJson($this->officerPath)->assertForbidden();
    $this->actingAs($this->officer)->postJson(str_replace(
        "/shadow-members/{$this->shadow->id}/", "/shadow-members/{$member->id}/", $this->officerPath
    ))->assertNotFound();
});

it('blocks another account from claiming an owned name and merges the same user character on confirmation', function () {
    $owned = Character::create($this->shadow->only('server_id', 'localization_id', 'game_id') + [
        'name' => 'Fennec', 'user_id' => $this->player->id,
    ]);
    $joined = $this->shadow->guildMember->joined_at;
    $this->guild->members()->create(['character_id' => $owned->id, 'joined_at' => $joined->copy()->subMonth()]);
    $token = ($this->issue)();
    $this->actingAs(User::factory()->create())->postJson($this->claimPath.'/preview', ['token' => $token])
        ->assertOk()->assertJsonMissingPath('existing_character')->assertJsonPath('blocked', 'Ник уже занят другим аккаунтом. Обратитесь к офицеру гильдии.');
    $this->postJson($this->claimPath.'/confirm', ['token' => $token, 'confirmed' => true, 'version' => str_repeat('a', 64), 'operation_id' => str_repeat('b', 32)])
        ->assertUnprocessable();
    $info = $this->actingAs($this->player)->postJson($this->claimPath.'/preview', ['token' => $token])
        ->assertOk()->assertJsonPath('existing_character.id', $owned->id)->json();
    $this->postJson($this->claimPath.'/confirm', ['token' => $token, 'version' => $info['version'], 'confirmed' => true, 'operation_id' => str_repeat('b', 32)])
        ->assertOk()->assertJsonPath('character_id', $owned->id);
    expect($this->shadow->fresh())->toBeNull()
        ->and($owned->guildMember->joined_at->equalTo($joined))->toBeTrue()
        ->and($this->guild->members()->whereIn('character_id', [$owned->id, $this->shadow->id])->count())->toBe(1);
});

it('requires a new preview after identity changes and rejects missing or invalid character fields', function () {
    $token = ($this->issue)();
    $preview = ['token' => $token];
    $version = $this->actingAs($this->player)->postJson($this->claimPath.'/preview', $preview)->assertOk()->json('version');
    $this->shadow->update(['name' => '']);
    $this->postJson($this->claimPath.'/confirm', $preview + ['confirmed' => true, 'version' => $version, 'operation_id' => str_repeat('b', 32)])->assertConflict();
    $version = $this->postJson($this->claimPath.'/preview', $preview)->assertOk()->json('version');
    $confirm = $preview + ['confirmed' => true, 'version' => $version, 'operation_id' => str_repeat('b', 32)];
    $this->postJson($this->claimPath.'/confirm', $confirm)->assertUnprocessable()->assertJsonValidationErrors('name');
    $this->postJson($this->claimPath.'/confirm', $confirm + ['name' => 'Name', 'game_class_ids' => [99999]])
        ->assertUnprocessable()->assertJsonValidationErrors('game_class_ids.0');
    $this->assertDatabaseCount('guild_shadow_claim_links', 1);
    $this->postJson($this->claimPath.'/confirm', $confirm + ['name' => 'Name'])->assertOk();
});

it('returns to a usable claim after email registration, verification and login', function () {
    Notification::fake();
    config(['logging.notifications_channel' => 'null', 'session.domain' => '.gg-hub.local']);
    $gameOrigin = 'http://game.gg-hub.local';
    $siteOrigin = 'http://gg-hub.local';
    $link = $this->actingAs($this->officer)->postJson($gameOrigin.$this->officerPath)->assertCreated()->json('path');
    $token = parse_url($link, PHP_URL_FRAGMENT);
    Auth::logout();
    $credentials = ['email' => 'fox@example.test', 'password' => 'Password1!'];
    $this->postJson('/api/v1/register', $credentials + ['password_confirmation' => 'Password1!'])
        ->assertCreated()->assertJsonPath('requires_email_verification', true);
    $user = User::where('email', $credentials['email'])->firstOrFail();
    $this->postJson($this->claimPath.'/preview', ['token' => $token])->assertOk()->assertJsonMissingPath('version');
    $this->postJson('/api/v1/login', $credentials)->assertUnprocessable();
    $url = URL::temporarySignedRoute('verification.verify', now()->addHour(), [
        'id' => $user->id, 'hash' => sha1($user->getEmailForVerification()),
    ]);
    $this->get($url)->assertRedirect();
    $login = $this->postJson($siteOrigin.'/api/v1/login', $credentials)->assertOk();
    $cookie = $login->getCookie(config('session.cookie'), false);
    expect(ltrim($cookie->getDomain(), '.'))->toBe('gg-hub.local');
    Auth::forgetGuards();
    $this->withCredentials()->withUnencryptedCookie($cookie->getName(), $cookie->getValue());
    $this->getJson($gameOrigin.'/api/v1/user')->assertOk()->assertJsonPath('user.id', $user->id);
    Auth::forgetGuards();
    $version = $this->postJson($siteOrigin.$this->claimPath.'/preview', ['token' => $token])->assertOk()->json('version');
    $this->postJson($this->claimPath.'/confirm', [
        'token' => $token, 'version' => $version, 'confirmed' => true, 'operation_id' => str_repeat('b', 32),
    ])->assertOk();
    expect($this->shadow->fresh())->toBeNull()
        ->and($user->characters()->sole()->name)->toBe('Fennec');
});

it('requires explicit officer conflict choices and rechecks the choices after the card changes', function () {
    $owned = Character::create($this->shadow->only('server_id', 'localization_id', 'game_id') + [
        'name' => 'Fennec', 'user_id' => $this->player->id,
    ]);
    $member = $this->guild->members()->create(['character_id' => $owned->id, 'dkp_coefficient' => 2]);
    $review = $this->actingAs($this->officer)->getJson($this->officerPath)->assertOk()
        ->assertJsonPath('conflicts.coefficient.target', '2.00')->json();
    $this->postJson($this->officerPath)->assertUnprocessable();
    $choices = ['conflicts_version' => $review['conflicts_version'], 'resolutions' => ['coefficient' => 'target']];
    $this->postJson($this->officerPath, array_replace($choices, ['conflicts_version' => str_repeat('0', 64)]))->assertConflict();
    $token = ($this->issue)($choices);
    $this->actingAs($this->player)->postJson($this->claimPath.'/preview', ['token' => $token])->assertOk()
        ->assertJsonPath('blocked', null);
    $member->update(['dkp_coefficient' => 3]);
    $info = $this->postJson($this->claimPath.'/preview', ['token' => $token])->assertOk()->json();
    expect($info['blocked'])->not->toBeNull();
    $this->postJson($this->claimPath.'/confirm', [
        'token' => $token, 'version' => $info['version'], 'confirmed' => true, 'operation_id' => str_repeat('b', 32),
    ])->assertConflict();
    $this->assertDatabaseCount('guild_shadow_claims', 0);
});

it('refuses a link if the issuer lost permission after issuance', function () {
    $token = ($this->issue)();
    $version = $this->actingAs($this->player)->postJson($this->claimPath.'/preview', ['token' => $token])->assertOk()->json('version');
    $this->guild->update(['leader_character_id' => null]);
    $this->postJson($this->claimPath.'/confirm', [
        'token' => $token, 'version' => $version, 'confirmed' => true, 'operation_id' => str_repeat('b', 32),
    ])->assertGone();
    expect($this->shadow->fresh()->user_id)->toBeNull();
});

it('carries an imported member through three events, a bank grant, joining normally, and a refund after linking', function () {
    $groupId = Permission::where('slug', 'link-shadow-members')->value('permission_group_id');
    foreach (['manage-shadow-members', 'dobavliat-sobytie', 'dobavliat-predmety', 'peredavat-predmety-polzovateliam', 'podtverzdenie-ili-otklonenie-zaiavok'] as $slug) {
        Permission::firstOrCreate(['scope' => PermissionScope::Guild, 'slug' => $slug], [
            'permission_group_id' => $groupId, 'name' => $slug,
        ]);
    }
    $this->guild->update(['dkp_enabled' => true]);
    $guildPath = "/api/v1/guilds/{$this->guild->id}";
    $rows = [['line' => 2, 'name' => 'Лиса']];
    $preview = $this->actingAs($this->officer)->postJson($guildPath.'/roster-import/preview', ['rows' => $rows])
        ->assertOk()->json();
    $this->postJson($guildPath.'/roster-import/apply', [
        'rows' => $rows,
        'choices' => [['line' => 2, 'action' => 'create']],
        'revision' => $preview['revision'],
        'operation_id' => $preview['operation_id'],
    ])->assertOk()->assertJsonPath('created', 1);
    $fox = Character::where('shadow_guild_id', $this->guild->id)->where('name', 'Лиса')->firstOrFail();
    $joinedAt = $fox->guildMember->joined_at;
    foreach ([30, 30, 20] as $points) {
        $this->postJson($guildPath.'/event-history', [
            'title' => 'Рейд', 'dkp_base_points' => $points,
            'participants' => [['character_id' => $fox->id]],
        ])->assertCreated();
    }
    $this->getJson("$guildPath/members/{$fox->id}/dkp")->assertOk()->assertJsonPath('data.balance', 80);
    $tier = $this->postJson($guildPath.'/bank/tiers', ['name' => 'T1', 'color' => '#448822'])->assertCreated()->json('data.id');
    $item = $this->postJson($guildPath.'/bank/items', [
        'name' => 'Кольцо', 'guild_bank_item_tier_id' => $tier, 'dkp_cost' => 20, 'quantity' => 1,
    ])->assertCreated()->json('data.id');
    $grant = $this->postJson($guildPath.'/bank/grants', [
        'guild_bank_item_id' => $item, 'received_by_character_id' => $fox->id, 'reason' => 'За рейды',
    ])->assertCreated()->assertJsonPath('data.dkp_charged', 20)->json('data.id');
    $this->getJson("$guildPath/members/{$fox->id}/dkp")->assertOk()->assertJsonPath('data.balance', 60);

    $this->travel(2)->days();
    $owned = $this->actingAs($this->player)->postJson('/api/v1/characters', $fox->only('game_id', 'localization_id', 'server_id', 'name'))
        ->assertCreated()->assertJsonPath('data.is_main', true)->json('data.id');
    $invitation = $this->actingAs($this->officer)->postJson($guildPath.'/invitations', ['character_id' => $owned])
        ->assertCreated()->json('data.id');
    $this->actingAs($this->player)->postJson("$guildPath/applications/$invitation/accept-invitation")->assertOk();
    $this->actingAs($this->officer)->postJson("$guildPath/members/$owned/dkp/adjust", ['amount' => 40])->assertCreated();
    $link = $this->postJson("$guildPath/shadow-members/{$fox->id}/claim-link")->assertCreated()->json('path');
    $token = parse_url($link, PHP_URL_FRAGMENT);
    $claim = "/api/v1/shadow-claims/{$fox->id}";
    $version = $this->actingAs($this->player)->postJson($claim.'/preview', ['token' => $token])->assertOk()
        ->assertJsonPath('summary.visits', 3)->assertJsonPath('summary.grants', 1)->assertJsonPath('summary.dkp', 60)
        ->assertJsonPath('existing_character.dkp', 40)->json('version');
    $confirmation = ['token' => $token, 'version' => $version, 'confirmed' => true, 'operation_id' => str_repeat('0', 32)];
    $this->postJson($claim.'/confirm', $confirmation)->assertOk()->assertJsonPath('character_id', $owned);
    $this->postJson($claim.'/confirm', $confirmation)->assertOk();
    $this->getJson("$guildPath/members/$owned/dkp")->assertOk()->assertJsonPath('data.balance', 100);
    expect(Character::findOrFail($owned)->guildMember->joined_at->eq($joinedAt))->toBeTrue();
    expect(DB::table('event_history_participants')->where('character_id', $owned)->count())->toBe(3);
    $this->assertDatabaseHas('guild_bank_item_grants', ['id' => $grant, 'received_by_character_id' => $owned]);
    $this->actingAs($this->officer)->deleteJson("$guildPath/bank/grants/$grant")->assertOk();
    $this->getJson("$guildPath/members/$owned/dkp")->assertOk()->assertJsonPath('data.balance', 120);
});
