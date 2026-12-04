<?php

use Domains\Character\Models\Character;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Guild\Models\Guild;
use Domains\Guild\Models\GuildApplication;
use Domains\Guild\Models\GuildMember;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;

use function Pest\Laravel\actingAs;

uses(RefreshDatabase::class);

it('lists and accepts the application character as its owner’s default comment author', function (
    string $status,
    bool $hasGuildCharacter,
    bool $applicantHasJoined,
    bool $useProfileAvatar
) {
    Bus::withoutDispatchingAfterResponses();
    Http::fake();
    config([
        'app.frontend_url' => 'https://gg-hub.test',
        'logging.notifications_channel' => 'notification-hub',
        'logging.channels.notification-hub.url' => 'https://hub.test',
        'logging.channels.notification-hub.token' => 'test-token',
    ]);
    $disk = Storage::fake('public');
    $guildOwner = User::factory()->create();
    $applicationOwner = User::factory()->create(['avatar' => 'avatars/account']);
    $disk->put('avatars/account/small.webp', 'profile');
    $disk->put('avatars/golas/small.webp', 'character');

    $game = Game::query()->create([
        'name' => 'Test Game',
        'slug' => 'test-game',
        'is_active' => true,
    ]);
    $localization = Localization::query()->create([
        'game_id' => $game->id,
        'code' => 'en',
        'name' => 'English',
        'is_active' => true,
    ]);
    $server = Server::query()->create([
        'game_id' => $game->id,
        'localization_id' => $localization->id,
        'name' => 'Test Server',
        'slug' => 'test-server',
        'is_active' => true,
    ]);
    $guild = Guild::query()->create([
        'game_id' => $game->id,
        'localization_id' => $localization->id,
        'server_id' => $server->id,
        'name' => 'Test Golas Guild',
        'slug' => 'test-guild',
        'owner_id' => $guildOwner->id,
        'is_recruiting' => true,
    ]);

    $characterData = [
        'game_id' => $game->id,
        'localization_id' => $localization->id,
        'server_id' => $server->id,
        'user_id' => $applicationOwner->id,
    ];
    $memberCharacter = Character::query()->create($characterData + ['name' => 'Existing Member']);
    if ($hasGuildCharacter) {
        GuildMember::query()->create([
            'guild_id' => $guild->id,
            'character_id' => $memberCharacter->id,
            'joined_at' => now()->subDay(),
        ]);
    }
    $applicationCharacter = Character::query()->create($characterData + [
        'name' => 'Golas',
        'avatar' => 'avatars/golas',
        'use_profile_avatar' => $useProfileAvatar,
    ]);
    if ($applicantHasJoined) {
        GuildMember::query()->create([
            'guild_id' => $guild->id,
            'character_id' => $applicationCharacter->id,
            'joined_at' => now(),
        ]);
    }
    $application = GuildApplication::query()->create([
        'guild_id' => $guild->id,
        'character_id' => $applicationCharacter->id,
        'form_data' => [],
        'status' => $status,
    ]);

    $url = "/api/v1/guilds/{$guild->id}/applications/{$application->id}/comments";
    $avatarUrl = $disk->url($useProfileAvatar ? 'avatars/account/small.webp' : 'avatars/golas/small.webp');
    $authors = actingAs($applicationOwner)->getJson($url)
        ->assertOk()
        ->assertJsonPath('meta.default_character_id', $applicationCharacter->id)
        ->assertJsonPath('meta.my_characters.0.id', $applicationCharacter->id)
        ->assertJsonPath('meta.my_characters.0.name', 'Golas')
        ->assertJsonPath('meta.my_characters.0.avatar_url', $avatarUrl)
        ->assertJsonCount($hasGuildCharacter ? 2 : 1, 'meta.my_characters');
    if ($hasGuildCharacter) {
        $authors->assertJsonPath('meta.my_characters.1.id', $memberCharacter->id)
            ->assertJsonPath('meta.my_characters.1.name', 'Existing Member');
    }

    $message = [
        'character_id' => $applicationCharacter->id,
        'body' => "Готов к рейду: {$applicationOwner->email} /characters/{$applicationCharacter->id}",
    ];
    $this->postJson($url, $message)->assertCreated()
        ->assertJsonPath('character_id', $applicationCharacter->id)
        ->assertJsonPath('author_name', 'Golas')
        ->assertJsonPath('author_avatar_url', $avatarUrl);
    $this->getJson($url)->assertOk()->assertJsonPath('data.0.author_name', 'Golas');

    $unavailable = Character::query()->create($characterData + ['name' => 'Other alt']);
    $this->postJson($url, ['character_id' => $unavailable->id] + $message)->assertUnprocessable();
    actingAs(User::factory()->create())->getJson($url)->assertNotFound();
    $this->postJson($url, $message)->assertNotFound();
    expect($application->comments()->count())->toBe(1);
    $link = "https://test-game.gg-hub.test/guilds/{$guild->id}/applications/list/{$application->id}";
    assertTelegramHubMessages(["Новый комментарий к заявке №{$application->id} в гильдию «Test Guild».\n{$link}"]);
})->with([
    'pending applicant outside the guild' => ['pending', false, false, false],
    'invited applicant with a guild character and account avatar' => ['invitation', true, false, true],
    'approved applicant present in the guild roster with another character' => ['approved', true, true, false],
]);
