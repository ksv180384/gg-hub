<?php

use Domains\Access\Models\PermissionGroup;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Guild\Models\Guild;
use Domains\Post\Enums\PostStatus;
use Domains\Post\Models\Post;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

it('lists journal posts and returns guild options only in guild scope', function () {
    $admin = User::factory()->create();
    $group = PermissionGroup::create(['name' => 'Journal administration']);
    $permission = $group->permissions()->create(['name' => 'Administration', 'slug' => 'admnistrirovanie']);
    $admin->directPermissions()->attach($permission);
    $this->actingAs($admin);

    $game = Game::create(['name' => 'Journal game', 'slug' => 'journal-game']);
    $localization = Localization::create(['game_id' => $game->id, 'code' => 'en', 'name' => 'English']);
    $server = Server::create([
        'game_id' => $game->id,
        'localization_id' => $localization->id,
        'name' => 'Journal server',
        'slug' => 'journal-server',
    ]);
    $guild = Guild::create([
        'game_id' => $game->id,
        'localization_id' => $localization->id,
        'server_id' => $server->id,
        'owner_id' => $admin->id,
        'name' => 'Journal guild',
        'slug' => 'journal-guild',
    ]);

    $guildPost = Post::create([
        'user_id' => $admin->id,
        'guild_id' => $guild->id,
        'game_id' => $game->id,
        'body' => 'Guild announcement',
        'is_visible_guild' => true,
        'is_visible_global' => true,
        'is_global_as_guild' => true,
        'status_guild' => PostStatus::Published->value,
        'status_global' => PostStatus::Published->value,
    ]);
    $this->travel(1)->minute();
    $personalPost = Post::create([
        'user_id' => $admin->id,
        'body' => 'Personal announcement',
        'is_visible_global' => true,
        'status_global' => PostStatus::Pending->value,
    ]);

    $url = 'http://admin.gg-hub.local/api/v1/admin/posts';
    $this->getJson($url)
        ->assertOk()
        ->assertJsonCount(2, 'data')
        ->assertJsonPath('data.0.id', $personalPost->id)
        ->assertJsonPath('data.0.author_name', $admin->name)
        ->assertJsonPath('data.1.id', $guildPost->id)
        ->assertJsonPath('data.1.author_name', $guild->name)
        ->assertJsonPath('meta.guilds', [])
        ->assertJsonPath('meta.games', [['id' => $game->id, 'name' => $game->name]])
        ->assertJsonPath('meta.pending_global_count', 1);

    $this->getJson($url.'?scope=guild')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $guildPost->id)
        ->assertJsonPath('meta.guilds', [['id' => $guild->id, 'name' => $guild->name]]);

    $this->getJson($url.'?scope=global&status=pending')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $personalPost->id)
        ->assertJsonPath('meta.guilds', []);
});

it('restricts the admin journal to users with administration permission', function () {
    $url = 'http://admin.gg-hub.local/api/v1/admin/posts';

    $this->getJson($url)->assertUnauthorized();
    $this->actingAs(User::factory()->create())->getJson($url)->assertForbidden();
});
