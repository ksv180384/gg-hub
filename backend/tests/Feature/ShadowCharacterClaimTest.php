<?php

use Domains\Access\Enums\PermissionScope;
use Domains\Access\Models\Permission;
use Domains\Access\Models\PermissionGroup;
use Domains\Character\Models\Character;
use Domains\Game\Models\Game;
use Domains\Game\Models\GameClass;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Guild\Models\Guild;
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

it('preserves guest previews, saves a private draft, and confirms just once on the original ID', function () {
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
    foreach ([1, 2] as $attempt) {
        $this->postJson($this->claimPath.'/confirm', $confirm)->assertOk()
            ->assertJsonPath('character_id', $this->shadow->id);
    }
    expect($this->shadow->fresh()->user_id)->toBe($this->player->id)
        ->and($this->shadow->fresh()->is_main)->toBeTrue()
        ->and($this->shadow->gameClasses()->count())->toBe(1);
    $this->assertDatabaseCount('guild_shadow_claims', 1);
    $this->assertDatabaseCount('guild_shadow_claim_drafts', 0);
    $this->assertDatabaseCount('guild_shadow_claim_links', 0);
    $this->postJson($this->claimPath.'/confirm', array_replace($confirm, ['operation_id' => str_repeat('c', 32)]))->assertGone();
    $this->actingAs(User::factory()->create())->postJson($this->claimPath.'/confirm', $confirm)->assertGone();
});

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
    $this->guild->members()->create(['character_id' => $owned->id, 'joined_at' => now()]);
    $token = ($this->issue)();
    $this->actingAs(User::factory()->create())->postJson($this->claimPath.'/preview', ['token' => $token])
        ->assertOk()->assertJsonMissingPath('existing_character')->assertJsonPath('blocked', 'Ник уже занят другим аккаунтом. Обратитесь к офицеру гильдии.');
    $this->postJson($this->claimPath.'/confirm', ['token' => $token, 'confirmed' => true, 'version' => str_repeat('a', 64), 'operation_id' => str_repeat('b', 32)])
        ->assertUnprocessable();
    $info = $this->actingAs($this->player)->postJson($this->claimPath.'/preview', ['token' => $token])
        ->assertOk()->assertJsonPath('existing_character.id', $owned->id)->json();
    $this->postJson($this->claimPath.'/confirm', ['token' => $token, 'version' => $info['version'], 'confirmed' => true, 'operation_id' => str_repeat('b', 32)])
        ->assertOk()->assertJsonPath('character_id', $owned->id);
    expect($this->shadow->fresh()->merged_into_character_id)->toBe($owned->id)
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
    expect($this->shadow->fresh()->user_id)->toBe($user->id);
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
