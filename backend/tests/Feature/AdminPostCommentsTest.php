<?php

use Domains\Access\Models\PermissionGroup;
use Domains\Character\Models\Character;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Post\Models\Post;
use Domains\Post\Models\PostComment;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function () {
    $this->url = 'http://admin.gg-hub.local/api/v1/admin/comments';
    $this->admin = User::factory()->create();
    $group = PermissionGroup::create(['name' => 'Comment moderation']);
    $permission = $group->permissions()->create(['name' => 'Administration', 'slug' => 'admnistrirovanie']);
    $this->admin->directPermissions()->attach($permission);
});

it('combines status, post, and literal text or author searches before paginating', function () {
    $this->freezeTime();
    $this->actingAs($this->admin);

    $author = User::factory()->create(['name' => 'Northern Scout']);
    $game = Game::create(['name' => 'Test game', 'slug' => 'test-game']);
    $locale = Localization::create(['game_id' => $game->id, 'name' => 'English', 'code' => 'en']);
    $server = Server::create([
        'game_id' => $game->id,
        'localization_id' => $locale->id,
        'name' => 'Test server',
        'slug' => 'test-server',
    ]);
    $character = Character::create([
        'user_id' => $author->id,
        'game_id' => $game->id,
        'localization_id' => $locale->id,
        'server_id' => $server->id,
        'name' => 'Dawn Archer',
    ]);
    $post = Post::create(['user_id' => $author->id, 'title' => 'Main post', 'body' => 'News']);
    $other = Post::create(['user_id' => $author->id, 'title' => 'Other post', 'body' => 'News']);
    $fields = ['user_id' => $author->id, 'character_id' => $character->id, 'post_id' => $post->id];
    $visible = PostComment::create($fields + ['body' => 'Progress 90%_!']);
    $hidden = PostComment::create($fields + ['body' => 'Under review', 'is_hidden' => true]);
    $deleted = PostComment::create($fields + ['body' => 'Removed', 'is_hidden' => true]);
    $deleted->delete();
    $otherHidden = PostComment::create([
        'post_id' => $other->id,
        'is_hidden' => true,
        'body' => 'Another hidden comment',
    ] + $fields);

    $cases = [
        [['status' => 'visible'], [$visible->id]],
        [['status' => 'hidden'], [$otherHidden->id, $hidden->id]],
        [['status' => 'deleted'], [$deleted->id]],
        [['search' => '%_!'], [$visible->id]],
        [['search' => 'missing'], []],
        [['search' => 'Dawn', 'status' => 'hidden', 'post_id' => $post->id], [$hidden->id]],
        [['search' => 'Scout', 'status' => 'visible'], [$visible->id]],
    ];
    foreach ($cases as [$filters, $expected]) {
        $response = $this->getJson($this->url.'?'.http_build_query($filters))->assertOk();
        expect(array_column($response->json('data'), 'id'))->toBe($expected);
        expect($response->json('meta.total'))->toBe(count($expected));
    }

    $this->getJson($this->url.'?page=2&per_page=1')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $deleted->id)
        ->assertJsonPath('data.0.user_id', $author->id)
        ->assertJsonPath('data.0.author_name', $character->name)
        ->assertJsonPath('data.0.is_deleted', true)
        ->assertJsonPath('meta.total', 4);

    foreach (['hide', 'unhide'] as $action) {
        $this->postJson($this->url."/{$visible->id}/".$action, ['reason' => 'Moderation'])->assertForbidden();
    }
    $this->deleteJson($this->url."/{$visible->id}", ['reason' => 'Moderation'])->assertForbidden();
    expect($visible->fresh()->is_hidden)->toBeFalse();
});

it('validates moderation filters', function () {
    $this->actingAs($this->admin)->getJson($this->url.'?'.http_build_query([
        'status' => 'archived',
        'search' => ['invalid'],
        'post_id' => -1,
    ]))->assertUnprocessable()->assertJsonValidationErrors(['status', 'search', 'post_id']);
});

it('restricts the moderation list to administrators', function () {
    $this->getJson($this->url)->assertUnauthorized();
    $this->actingAs(User::factory()->create())->getJson($this->url)->assertForbidden();
});
