<?php

use App\Http\Resources\Post\PostListResource;
use App\Http\Resources\Post\PostResource;
use Domains\Access\Models\PermissionGroup;
use Domains\Character\Models\Character;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Guild\Actions\GetUserGuildPermissionSlugsAction;
use Domains\Guild\Models\Guild;
use Domains\Guild\Models\GuildMember;
use Domains\Post\Actions\PublishGlobalPostAction;
use Domains\Post\Models\Post;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

beforeEach(function () {
    config(['logging.notifications_channel' => 'null']);
    Storage::fake('public');
    $this->author = User::factory()->create();
    $this->game = Game::create(['name' => 'Journal game', 'slug' => 'journal-game']);
    $locale = Localization::create(['game_id' => $this->game->id, 'code' => 'ru', 'name' => 'Russian']);
    $server = Server::create([
        'game_id' => $this->game->id,
        'localization_id' => $locale->id,
        'name' => 'Journal server',
        'slug' => 'journal-server',
    ]);
    $context = ['game_id' => $this->game->id, 'localization_id' => $locale->id, 'server_id' => $server->id];
    $this->guild = Guild::create($context + ['name' => 'Nomads', 'slug' => 'nomads', 'owner_id' => $this->author->id]);
    $character = Character::create($context + ['name' => 'Mage', 'user_id' => $this->author->id]);
    GuildMember::create(['guild_id' => $this->guild->id, 'character_id' => $character->id, 'joined_at' => now()]);
    $this->payload = [
        'character_id' => $character->id,
        'guild_id' => $this->guild->id,
        'game_id' => $this->game->id,
        'title' => 'Тактика',
        'body' => '<p>Тактика рейда</p>',
        'is_visible_global' => true,
        'is_visible_guild' => true,
        'status_global' => 'draft',
        'status_guild' => 'draft',
    ];
});

it('returns consistent post details after admin publication', function (bool $hasGuild, bool $deletedGuild, string $guildStatus) {
    $moderator = User::factory()->create();
    $group = PermissionGroup::create(['name' => 'Moderation']);
    $moderator->directPermissions()->attach($group->permissions()->create([
        'name' => 'Administration',
        'slug' => 'admnistrirovanie',
    ]));

    $post = Post::create(array_merge($this->payload, [
        'user_id' => $this->author->id,
        'guild_id' => $hasGuild ? $this->guild->id : null,
        'is_visible_guild' => $hasGuild,
        'is_global_as_guild' => $deletedGuild,
        'status_global' => 'pending',
        'status_guild' => $guildStatus,
    ]));
    if ($deletedGuild) {
        $this->guild->delete();
    }
    $post->postComments()->create([
        'user_id' => $this->author->id,
        'character_id' => $this->payload['character_id'],
        'body' => 'Комментарий',
    ]);

    $url = "http://admin.gg-hub.local/api/v1/admin/posts/{$post->id}";
    $this->actingAs($moderator)->postJson($url.'/publish')->assertForbidden();
    expect($post->fresh()->status_global)->toBe('pending');
    $moderator->directPermissions()->attach($group->permissions()->create([
        'name' => 'Publish posts',
        'slug' => 'publikovat-post',
    ]));

    $response = $this->postJson($url.'/publish')->assertOk()
        ->assertJsonPath('status_global', 'published')
        ->assertJsonPath('status_guild', $guildStatus === 'pending' ? 'published' : $guildStatus)
        ->assertJsonPath('guild_deleted_at', $deletedGuild ? $this->guild->deleted_at->toIso8601String() : null)
        ->assertJsonPath('game_name', $this->game->name)
        ->assertJsonPath('comments_count', 1)
        ->assertJsonPath('author_name', $deletedGuild ? $this->guild->name : 'Mage');
    $this->getJson($url)->assertOk()->assertExactJson($response->json());
    expect($post->fresh()->published_at_global)->not->toBeNull();
})->with([
    'only the global journal' => [false, false, 'hidden'],
    'both journals awaiting moderation' => [true, false, 'pending'],
    'a post signed by a deleted guild' => [true, true, 'draft'],
]);

it('serializes posts even when optional relations were not loaded', function () {
    $post = Post::create($this->payload + ['user_id' => $this->author->id, 'is_global_as_guild' => true])->fresh();
    foreach ([new PostResource($post), new PostListResource($post)] as $resource) {
        $data = $resource->resolve();
        expect($data['guild_deleted_at'])->toBeNull()
            ->and($data['author_name'])->toBeNull()
            ->and($data['author_avatar_url'])->toBeNull()
            ->and($post->getRelations())->toBeEmpty();
    }
});

it('lists the owner’s posts newest first with the number of remaining comments and replies', function () {
    $this->travelTo(now()->startOfDay());
    $post = Post::create($this->payload + ['user_id' => $this->author->id]);
    $commentData = [
        'user_id' => $this->author->id,
        'character_id' => $this->payload['character_id'],
        'body' => 'Комментарий',
    ];
    $parent = $post->postComments()->create($commentData);
    $post->postComments()->create($commentData + ['parent_id' => $parent->id]);
    $post->postComments()->create($commentData)->delete();
    $this->travel(1)->minute();
    $newest = Post::create($this->payload + ['user_id' => $this->author->id]);
    Post::create($this->payload + ['user_id' => User::factory()->create()->id]);

    $this->actingAs($this->author)->getJson('/api/v1/user/posts')
        ->assertOk()
        ->assertJsonCount(2, 'data')
        ->assertJsonPath('data.0.id', $newest->id)
        ->assertJsonPath('data.0.comments_count', 0)
        ->assertJsonPath('data.1.id', $post->id)
        ->assertJsonPath('data.1.comments_count', 2);
});

it('applies each publication status to its own journal and detail URL', function () {
    $moderates = false;
    $this->mock(GetUserGuildPermissionSlugsAction::class)
        ->shouldReceive('__invoke')->andReturnUsing(function () use (&$moderates) {
            return collect($moderates ? ['publikovat-post'] : []);
        });
    $globalIds = [];
    $guildIds = [];
    $posts = [];
    foreach ([
        ['published', 'draft', true, true, true],
        ['pending', 'published', true, true, true],
        ['hidden', 'blocked', true, true, true],
        ['rejected', 'pending', true, true, true],
        ['draft', 'rejected', true, true, true],
        ['blocked', 'hidden', true, true, true],
        ['published', 'published', false, false, true],
        ['published', 'published', true, true, false],
    ] as [$global, $guild, $visibleGlobal, $visibleGuild, $dated]) {
        $post = Post::create(array_merge($this->payload, [
            'user_id' => $this->author->id,
            'status_global' => $global,
            'status_guild' => $guild,
            'is_visible_global' => $visibleGlobal,
            'is_visible_guild' => $visibleGuild,
            'published_at_global' => $dated ? now() : null,
            'published_at_guild' => $dated ? now() : null,
        ]));
        $posts[] = $post;
        $public = $visibleGlobal && $dated && $global === 'published';
        $this->getJson("/api/v1/posts/{$post->id}")->assertStatus($public ? 200 : 404);
        if ($public) {
            $globalIds[] = $post->id;
        }
        if ($visibleGuild && $dated && $guild === 'published') {
            $guildIds[] = $post->id;
        }
    }

    $list = $this->getJson("/api/v1/games/{$this->game->id}/journal-posts")->assertOk();
    expect(array_column($list->json('data'), 'id'))->toBe($globalIds);
    $guildUrl = "/api/v1/guilds/{$this->guild->id}/posts";
    $this->actingAs(User::factory()->create());
    $this->getJson($guildUrl.'/'.$guildIds[0])->assertNotFound();

    $this->actingAs($this->author);
    $list = $this->getJson($guildUrl)->assertOk();
    expect(array_column($list->json('data'), 'id'))->toBe($guildIds);
    foreach ($posts as $post) {
        $this->getJson($guildUrl.'/'.$post->id)->assertStatus(in_array($post->id, $guildIds) ? 200 : 404);
    }
    $this->getJson($guildUrl.'/pending')->assertForbidden();
    $moderates = true;
    $this->getJson($guildUrl.'/pending')->assertOk()->assertJsonPath('data.0.id', $posts[3]->id);
    $this->getJson($guildUrl.'/'.$posts[3]->id)->assertOk();
    $this->getJson($guildUrl.'/'.$posts[6]->id)->assertNotFound();
});

it('saves and moderates the two destinations independently on creation and edit', function (bool $canPublish) {
    $permissions = ['dobavliat-post', 'redaktirovat-post'];
    if ($canPublish) {
        $permissions[] = 'publikovat-post';
    }
    $this->mock(GetUserGuildPermissionSlugsAction::class)
        ->shouldReceive('__invoke')->andReturn(collect($permissions));
    $this->actingAs($this->author);
    $payload = array_merge($this->payload, ['status_global' => 'published']);
    $this->postJson('/api/v1/user/posts', $payload)->assertSuccessful();
    $post = Post::sole();
    expect($post->status_global)->toBe('pending')->and($post->status_guild)->toBe('draft');
    app(PublishGlobalPostAction::class)($post);
    $approvedAt = $post->published_at_global;
    $payload['status_guild'] = 'published';
    $this->putJson("/api/v1/user/posts/{$post->id}", $payload)->assertSuccessful();
    $post->refresh();
    expect($post->status_global)->toBe('published')
        ->and($post->published_at_global->equalTo($approvedAt))->toBeTrue()
        ->and($post->status_guild)->toBe($canPublish ? 'published' : 'pending')
        ->and($post->published_at_guild !== null)->toBe($canPublish);

    $payload['title'] = 'Обновлённая тактика';
    $payload['is_visible_guild'] = false;
    $this->putJson("/api/v1/user/posts/{$post->id}", $payload)->assertSuccessful();
    $post->refresh();
    expect($post->status_global)->toBe('pending')
        ->and($post->published_at_global)->toBeNull()
        ->and($post->status_guild)->toBe($canPublish ? 'hidden' : 'pending')
        ->and($post->is_visible_guild)->toBe(! $canPublish);
})->with([true, false]);

it('keeps a moderation block when the author changes the other journal', function () {
    $post = Post::create(array_merge($this->payload, [
        'user_id' => $this->author->id,
        'status_global' => 'blocked',
    ]));
    $payload = array_merge($this->payload, ['status_global' => 'published', 'is_visible_guild' => false]);
    $url = "/api/v1/user/posts/{$post->id}";
    $this->actingAs(User::factory()->create())->putJson($url, $payload)->assertForbidden();
    $this->actingAs($this->author)->putJson($url, $payload)->assertSuccessful();
    $post->refresh();
    expect($post->status_global)->toBe('blocked')->and($post->status_guild)->toBe('hidden');
    $post->update(['status_guild' => 'blocked']);
    $this->putJson($url, $payload)->assertForbidden();
});

it('preserves video position in the saved body and journal excerpt', function (string $align) {
    $this->actingAs($this->author);
    $src = 'https://www.youtube.com/embed/abcdefghijk';
    $left = $align === 'left' ? '0' : 'auto';
    $right = $align === 'right' ? '0' : 'auto';
    $markup = "<div data-video-embed='' data-align='{$align}' data-src='{$src}' style='max-width:640px;margin-left:{$left};margin-right:{$right}'><iframe src='{$src}'></iframe></div>";
    $this->postJson('/api/v1/user/posts', array_merge($this->payload, [
        'is_visible_guild' => false,
        'body' => $markup,
    ]))->assertSuccessful();
    $post = Post::sole();
    foreach ([$post->body, $post->preview] as $html) {
        $dom = new DOMDocument;
        $dom->loadHTML($html);
        $embed = (new DOMXPath($dom))->query('//div[@data-video-embed]')->item(0);
        expect($embed->getAttribute('data-align'))->toBe($align)
            ->and($embed->getElementsByTagName('iframe')->length)->toBe(1);
        $style = str_replace(' ', '', $embed->getAttribute('style'));
        expect($style)->toContain('margin-left:'.$left, 'margin-right:'.$right);
    }
})->with(['left', 'center', 'right']);
