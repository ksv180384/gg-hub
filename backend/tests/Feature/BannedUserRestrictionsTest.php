<?php

use Domains\Character\Models\Character;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Guild\Models\Guild;
use Domains\Guild\Models\GuildApplication;
use Domains\Guild\Models\GuildApplicationComment;
use Domains\Post\Models\Post;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

beforeEach(function () {
    $this->user = User::factory()->create();
    $this->bannedUser = User::factory()->banned()->create();

    $game = Game::query()->create([
        'name' => 'Test Game',
        'slug' => 'test-game',
        'is_active' => true,
    ]);

    $localization = Localization::query()->create([
        'game_id' => $game->id,
        'code' => 'ru',
        'name' => 'RU',
        'is_active' => true,
    ]);

    $server = Server::query()->create([
        'game_id' => $game->id,
        'localization_id' => $localization->id,
        'name' => 'Test Server',
        'slug' => 'test-server',
        'is_active' => true,
    ]);

    $this->character = Character::query()->create([
        'user_id' => $this->user->id,
        'game_id' => $game->id,
        'localization_id' => $localization->id,
        'server_id' => $server->id,
        'name' => 'Allowed Character',
    ]);

    $this->bannedCharacter = Character::query()->create([
        'user_id' => $this->bannedUser->id,
        'game_id' => $game->id,
        'localization_id' => $localization->id,
        'server_id' => $server->id,
        'name' => 'Banned Character',
    ]);
});

it('forbids banned users from creating posts', function () {
    $this->actingAs($this->bannedUser)
        ->postJson('/api/v1/user/posts', [
            'title' => 'Post title',
            'body' => 'Post body',
            'character_id' => $this->bannedCharacter->id,
            'is_visible_global' => false,
            'is_visible_guild' => false,
        ])
        ->assertForbidden()
        ->assertJson(['message' => 'Ваш аккаунт заблокирован. Вы не можете выполнять это действие.']);
});

it('rejects a fresh password login for a banned account', function () {
    $this->postJson('/api/v1/login', [
        'email' => $this->bannedUser->email,
        'password' => 'password',
    ])->assertUnprocessable()
        ->assertJsonPath('errors.email.0', 'Аккаунт заблокирован. Обратитесь к администратору.');
    $this->assertGuest();
});

it('enforces writing restrictions in an accessible application discussion after a ban', function () {
    Http::fake();
    $character = $this->bannedCharacter;
    $guild = Guild::create([
        'game_id' => $character->game_id,
        'localization_id' => $character->localization_id,
        'server_id' => $character->server_id,
        'owner_id' => $this->user->id,
        'name' => 'Discussion guild',
        'slug' => 'discussion-guild',
    ]);
    $application = GuildApplication::create([
        'guild_id' => $guild->id,
        'character_id' => $character->id,
        'status' => 'pending',
        'form_data' => [],
    ]);
    $comment = GuildApplicationComment::create([
        'guild_application_id' => $application->id,
        'user_id' => $this->bannedUser->id,
        'character_id' => $character->id,
        'body' => 'Earlier comment',
    ]);
    $url = "/api/v1/guilds/{$guild->id}/applications/{$application->id}/comments";
    $this->actingAs($this->bannedUser);
    $this->getJson('/api/v1/user')->assertOk()->assertJsonPath('user.id', $this->bannedUser->id);
    $this->getJson($url)->assertOk()->assertJsonPath('data.0.body', 'Earlier comment');
    $this->postJson($url, ['body' => 'New comment', 'character_id' => $character->id])->assertForbidden();
    $this->patchJson($url."/{$comment->id}", ['body' => 'Edited comment'])->assertForbidden();
    expect($comment->fresh()->body)->toBe('Earlier comment');
    $this->deleteJson($url."/{$comment->id}")->assertOk();
    $this->assertSoftDeleted($comment);
});

it('allows non-banned users to create posts', function () {
    $this->actingAs($this->user)
        ->postJson('/api/v1/user/posts', [
            'title' => 'Post title',
            'body' => 'Post body',
            'character_id' => $this->character->id,
            'is_visible_global' => false,
            'is_visible_guild' => false,
        ])
        ->assertSuccessful();
});

it('forbids banned users from updating posts', function () {
    $post = Post::query()->create([
        'user_id' => $this->bannedUser->id,
        'body' => 'Original body',
        'status_global' => 'published',
        'status_guild' => null,
        'published_at_global' => now(),
    ]);

    $this->actingAs($this->bannedUser)
        ->patchJson("/api/v1/user/posts/{$post->id}", [
            'body' => 'Updated body',
            'is_visible_global' => false,
            'is_visible_guild' => false,
        ])
        ->assertForbidden();
});
