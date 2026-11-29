<?php

use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Guild\Models\Guild;
use Domains\Post\Enums\PostStatus;
use Domains\Post\Models\Post;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;

uses(LazilyRefreshDatabase::class);

it('includes global post URL with game subdomain when post has game', function () {
    config(['app.frontend_url' => 'https://gg-hub.test']);

    $author = User::factory()->create();

    $game = Game::query()->create([
        'name' => 'Test Game',
        'slug' => 'tl',
        'description' => null,
        'image' => null,
        'is_active' => true,
    ]);

    $post = Post::create([
        'user_id' => $author->id,
        'character_id' => null,
        'guild_id' => null,
        'game_id' => $game->id,
        'title' => 'In journal',
        'preview' => null,
        'body' => 'Body',
        'is_visible_global' => true,
        'is_visible_guild' => false,
        'is_anonymous' => false,
        'is_global_as_guild' => false,
        'status_global' => PostStatus::Published->value,
        'status_guild' => null,
        'published_at_global' => now(),
        'published_at_guild' => null,
        'published_at' => null,
        'views_count' => 0,
    ]);

    $this->get('/sitemap.xml')
        ->assertOk()
        ->assertSee('https://tl.gg-hub.test/posts/'.$post->id, false);
});

it('includes games catalog page URL', function () {
    config(['app.frontend_url' => 'https://gg-hub.test']);

    $this->get('/sitemap.xml')
        ->assertOk()
        ->assertSee('https://gg-hub.test/games', false);
});

it('lists a public guild profile on its game host and omits deleted guilds', function () {
    config(['app.frontend_url' => 'https://gg-hub.test:8443']);

    $game = Game::create(['name' => 'Test Game', 'slug' => 'tl']);
    $locale = Localization::create(['game_id' => $game->id, 'code' => 'ru', 'name' => 'Russian']);
    $server = Server::create([
        'game_id' => $game->id,
        'localization_id' => $locale->id,
        'name' => 'Test server',
        'slug' => 'test-server',
    ]);
    $guild = Guild::create([
        'game_id' => $game->id,
        'localization_id' => $locale->id,
        'server_id' => $server->id,
        'owner_id' => User::factory()->create()->id,
        'name' => 'Nomads',
        'slug' => 'nomads',
        'is_recruiting' => false,
    ]);

    $this->get('/sitemap.xml')
        ->assertOk()
        ->assertSee("https://tl.gg-hub.test:8443/guilds/{$guild->id}/info", false)
        ->assertDontSee("https://gg-hub.test:8443/guilds/{$guild->id}/info", false);

    $guild->delete();
    $this->get('/sitemap.xml')->assertOk()->assertDontSee("/guilds/{$guild->id}/info", false);
});

it('includes active game home URL with game subdomain', function () {
    config(['app.frontend_url' => 'https://gg-hub.test']);

    Game::query()->create([
        'name' => 'Test Game',
        'slug' => 'aion2',
        'description' => null,
        'image' => null,
        'is_active' => true,
    ]);

    $this->get('/sitemap.xml')
        ->assertOk()
        ->assertSee('https://aion2.gg-hub.test/', false);
});

it('includes global post URL on base host when post has no game', function () {
    config(['app.frontend_url' => 'https://gg-hub.test']);

    $author = User::factory()->create();

    $post = Post::create([
        'user_id' => $author->id,
        'character_id' => null,
        'guild_id' => null,
        'game_id' => null,
        'title' => 'No game',
        'preview' => null,
        'body' => 'Body',
        'is_visible_global' => true,
        'is_visible_guild' => false,
        'is_anonymous' => false,
        'is_global_as_guild' => false,
        'status_global' => PostStatus::Published->value,
        'status_guild' => null,
        'published_at_global' => now(),
        'published_at_guild' => null,
        'published_at' => null,
        'views_count' => 0,
    ]);

    $this->get('/sitemap.xml')
        ->assertOk()
        ->assertSee('https://gg-hub.test/posts/'.$post->id, false);
});
