<?php

use Domains\Character\Models\Character;
use Domains\Event\Models\Event;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Guild\Models\Guild;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

function createDiscordEventFixture(string $userTimezone, string $startsAtUtc, string $title): array
{
    $user = User::factory()->create(['timezone' => $userTimezone, 'email' => 'player@example.test']);
    $game = Game::query()->create([
        'name' => 'G',
        'slug' => 'g-discord',
        'is_active' => true,
    ]);
    $loc = Localization::query()->create([
        'game_id' => $game->id,
        'code' => 'en',
        'name' => 'EN',
        'is_active' => true,
    ]);
    $server = Server::query()->create([
        'game_id' => $game->id,
        'localization_id' => $loc->id,
        'name' => 'S',
        'slug' => 's-discord',
        'is_active' => true,
    ]);
    $guild = Guild::query()->create([
        'game_id' => $game->id,
        'localization_id' => $loc->id,
        'server_id' => $server->id,
        'name' => 'Guild',
        'slug' => 'guild-discord',
        'owner_id' => $user->id,
        'is_recruiting' => false,
        'discord_webhook_url' => 'https://discord.com/api/webhooks/1/token',
        'discord_notify_event_starting' => true,
    ]);
    $character = Character::query()->create([
        'user_id' => $user->id,
        'game_id' => $game->id,
        'localization_id' => $loc->id,
        'server_id' => $server->id,
        'name' => 'Hero',
        'use_profile_avatar' => false,
        'is_main' => true,
    ]);
    $event = Event::query()->create([
        'guild_id' => $guild->id,
        'created_by_character_id' => $character->id,
        'title' => $title,
        'starts_at' => $startsAtUtc,
        'send_discord_notification' => true,
        'recurrence' => 'once',
    ]);

    return compact('guild', 'event');
}

it('sends the cleaned event title with the local starting time and calendar link', function (
    string $timezone,
    string $title,
    ?string $expectedTitle,
    string $time,
) {
    Carbon::setTestNow(Carbon::parse('2026-05-16 10:00:00', 'UTC'));
    config([
        'app.frontend_url' => 'https://gg-hub.test',
        'logging.channels.notification-hub.url' => 'https://hub.test',
        'logging.channels.notification-hub.token' => 'test-token',
    ]);
    Bus::withoutDispatchingAfterResponses();
    Http::fake();
    ['guild' => $guild, 'event' => $event] = createDiscordEventFixture($timezone, '2026-05-16 10:10:00', $title);

    Artisan::call('discord:notify-events-starting');

    $label = $expectedTitle ?? "№{$event->id}";
    $url = "https://g-discord.gg-hub.test/guilds/{$guild->id}/calendar?date=2026-05-16";
    Http::assertSentCount(1);
    Http::assertSent(fn (Request $request) => $request->url() === 'https://hub.test/api/discord'
        && $request->data() === [
            'webhook_url' => $guild->discord_webhook_url,
            'content' => "Через 10 минут начнётся событие {$label} (старт в {$time})\n{$url}",
        ]
    );
})->with([
    'clean title in UTC' => ['UTC', 'Осада замка', '«Осада замка»', '10:10'],
    'mixed title in Moscow time' => ['Europe/Moscow', 'Осада Hero замка player@example.test /characters/1', '«Осада замка»', '13:10'],
    'only private details' => ['UTC', 'Hero player@example.test /characters/1', null, '10:10'],
]);

