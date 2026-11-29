<?php

use Domains\Character\Models\Character;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpKernel\Exception\ServiceUnavailableHttpException;

uses(RefreshDatabase::class);

beforeEach(function () {
    $this->disk = Storage::fake('public');
    $this->owner = User::factory()->create(['avatar' => 'users/owner/avatar']);
    $this->disk->put('users/owner/avatar/small.webp', 'profile');
    $game = Game::create(['name' => 'Avatar game', 'slug' => 'avatar-game']);
    $localization = Localization::create(['game_id' => $game->id, 'code' => 'ru', 'name' => 'Russian']);
    $server = Server::create([
        'game_id' => $game->id,
        'localization_id' => $localization->id,
        'name' => 'Avatar server',
        'slug' => 'avatar-server',
    ]);
    $this->fields = [
        'name' => 'Archer',
        'game_id' => $game->id,
        'localization_id' => $localization->id,
        'server_id' => $server->id,
    ];
    $this->character = Character::create($this->fields + [
        'user_id' => $this->owner->id,
        'use_profile_avatar' => true,
    ]);
    $this->oldAvatar = 'characters/'.$this->character->id.'/avatar/old';
    $this->character->update(['avatar' => $this->oldAvatar]);
    $this->disk->put($this->oldAvatar.'/small.jpg', 'previous small');
    $this->disk->put($this->oldAvatar.'/large.jpg', 'previous large');
    $this->url = '/api/v1/characters/'.$this->character->id;
});

it('returns the original avatar preview only to its owner on the edit endpoint', function () {
    $this->getJson($this->url)->assertUnauthorized();
    $this->actingAs($this->owner)->getJson($this->url)->assertOk()
        ->assertJsonPath('data.own_avatar_url', $this->disk->url($this->oldAvatar.'/small.jpg'))
        ->assertJsonPath('data.avatar_url', $this->disk->url('users/owner/avatar/small.webp'));
    $this->getJson('/api/v1/characters')->assertOk()->assertJsonMissingPath('data.0.own_avatar_url');
    $this->actingAs(User::factory()->create())->getJson($this->url)->assertNotFound();
    $this->putJson($this->url, $this->fields + ['remove_avatar' => true])->assertNotFound();
    $this->getJson('/api/v1/games/'.$this->character->game_id.'/characters/'.$this->character->id)
        ->assertOk()->assertJsonPath('id', $this->character->id)->assertJsonMissingPath('own_avatar_url');
    $this->disk->assertExists($this->oldAvatar.'/small.jpg');
    $this->disk->delete($this->oldAvatar.'/small.jpg');
    $this->actingAs($this->owner)->getJson($this->url)->assertOk()
        ->assertJsonStructure(['data' => ['own_avatar_url']])->assertJsonPath('data.own_avatar_url', null);
});

it('removes both character avatar variants and keeps the profile avatar', function () {
    $this->actingAs($this->owner)->putJson($this->url, $this->fields + ['remove_avatar' => true])->assertOk();
    expect($this->character->fresh()->avatar)->toBeNull();
    $this->disk->assertMissing([$this->oldAvatar.'/small.jpg', $this->oldAvatar.'/large.jpg']);
    $this->disk->assertExists('users/owner/avatar/small.webp');
    $this->getJson($this->url)->assertOk()
        ->assertJsonPath('data.own_avatar_url', null)
        ->assertJsonPath('data.avatar_url', $this->disk->url('users/owner/avatar/small.webp'));
});

it('preserves the inactive upload when switching avatar source', function () {
    $this->actingAs($this->owner)->putJson($this->url, $this->fields + ['use_profile_avatar' => false])
        ->assertOk()->assertJsonPath('data.avatar_url', $this->disk->url($this->oldAvatar.'/small.jpg'));
    $this->putJson($this->url, $this->fields + ['use_profile_avatar' => true])
        ->assertOk()->assertJsonPath('data.avatar_url', $this->disk->url('users/owner/avatar/small.webp'));
    expect($this->character->fresh()->avatar)->toBe($this->oldAvatar);
    $this->disk->assertExists($this->oldAvatar.'/small.jpg');
});

it('stores a replacement image in both sizes before deleting the old one', function () {
    $this->actingAs($this->owner)->postJson($this->url, $this->fields + [
        'avatar' => UploadedFile::fake()->image('new.png', 360, 360),
        'remove_avatar' => true,
        'use_profile_avatar' => false,
    ])->assertOk();
    $newAvatar = $this->character->fresh()->avatar;
    expect($newAvatar)->not->toBe($this->oldAvatar);
    $this->disk->assertExists([$newAvatar.'/large.webp', $newAvatar.'/small.webp']);
    $this->disk->assertMissing($this->oldAvatar);
    $this->getJson($this->url)->assertOk()->assertJsonPath('data.own_avatar_url', $this->disk->url($newAvatar.'/small.webp'));
});

it('retains the old image on validation and database failures', function () {
    $this->actingAs($this->owner)->postJson($this->url, $this->fields + [
        'avatar' => UploadedFile::fake()->create('document.txt', 1, 'text/plain'),
        'remove_avatar' => true,
    ])->assertUnprocessable()->assertJsonValidationErrors('avatar');
    Character::updating(function (Character $character) {
        if ($character->isDirty('avatar')) {
            abort(503);
        }
    });
    $this->postJson($this->url, $this->fields + ['avatar' => UploadedFile::fake()->image('new.png')])
        ->assertServiceUnavailable();
    expect($this->character->fresh()->avatar)->toBe($this->oldAvatar)
        ->and($this->disk->directories(dirname($this->oldAvatar)))->toBe([$this->oldAvatar]);
    $this->disk->assertExists([$this->oldAvatar.'/large.jpg', $this->oldAvatar.'/small.jpg']);
});

it('cleans up partially written replacements if writing the small variant fails', function () {
    $file = UploadedFile::fake()->image('new.png');
    $decoder = Mockery::mock();
    $decoder->shouldReceive('read')->once()->ordered()->andReturn(app('image')->read($file->getRealPath()));
    $decoder->shouldReceive('read')->once()->ordered()->andThrow(new ServiceUnavailableHttpException);
    app()->instance('image', $decoder);

    $this->actingAs($this->owner)->postJson($this->url, $this->fields + ['avatar' => $file])
        ->assertServiceUnavailable();

    expect($this->character->fresh()->avatar)->toBe($this->oldAvatar)
        ->and($this->disk->directories(dirname($this->oldAvatar)))->toBe([$this->oldAvatar]);
    $this->disk->assertExists([$this->oldAvatar.'/large.jpg', $this->oldAvatar.'/small.jpg']);
});

it('discards uploaded files when creating a character rolls back', function () {
    Character::updating(function (Character $character) {
        if ($character->isDirty('avatar')) {
            abort(503);
        }
    });
    $filesBefore = $this->disk->allFiles();
    $fields = array_merge($this->fields, ['name' => 'Warrior', 'avatar' => UploadedFile::fake()->image('new.png')]);
    $this->actingAs($this->owner)->postJson('/api/v1/characters', $fields)->assertServiceUnavailable();

    expect(Character::where('name', 'Warrior')->exists())->toBeFalse()
        ->and($this->disk->allFiles())->toBe($filesBefore);
});
