<?php

use App\Actions\Notification\SendPollNotificationAction;
use App\Actions\Notification\SendPostOrCommentNotificationAction;
use Domains\Access\Models\PermissionGroup;
use Domains\Game\Models\Game;
use Domains\Guild\Models\Guild;
use Domains\Poll\Models\Poll;
use Domains\Post\Models\Post;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Http;

uses(LazilyRefreshDatabase::class);

beforeEach(function () {
    config([
        'app.domains' => ['gg-hub.test'],
        'app.frontend_url' => 'https://gg-hub.test',
        'logging.notifications_channel' => 'notification-hub',
        'logging.channels.notification-hub.url' => 'https://hub.test',
        'logging.channels.notification-hub.token' => 'test-token',
    ]);
    Bus::withoutDispatchingAfterResponses();
    Http::fake();

    $this->privateText = 'PrivateMage player@example.test https://gg-hub.test/characters/872';
    $this->guild = (new Guild)->forceFill([
        'id' => 28,
        'name' => $this->privateText,
        'discord_webhook_url' => 'https://discord.test/api/webhooks/1/test',
        'discord_notify_poll_started' => true,
        'discord_notify_post_published' => true,
    ])->setRelation('game', new Game(['slug' => 'game']));
});

it('sends a poll number and guild link to both channels when its title contains private information', function () {
    $poll = (new Poll)->forceFill(['id' => 45, 'title' => $this->privateText])
        ->setRelation('guild', $this->guild);
    app(SendPollNotificationAction::class)->pollCreated($poll);

    $message = "Создано голосование №45.\nhttps://game.gg-hub.test/guilds/28/polls";
    Http::assertSentCount(2);
    assertTelegramHubMessages([$message]);
    Http::assertSent(fn (Request $request) => $request->url() === 'https://hub.test/api/discord'
        && $request->data() === ['webhook_url' => $this->guild->discord_webhook_url, 'content' => $message]);
});

it('links to a published guild post without exporting the title or author', function () {
    $post = (new Post)->forceFill([
        'id' => 52,
        'guild_id' => 28,
        'user_id' => 791,
        'character_id' => 872,
        'title' => $this->privateText,
        'status_guild' => 'published',
    ])->setRelation('guild', $this->guild);
    app(SendPostOrCommentNotificationAction::class)->postCreated($post);

    $url = 'https://game.gg-hub.test/guilds/28/posts/52';
    Http::assertSentCount(2);
    assertTelegramHubMessages(['Создан пост: '.$url]);
    Http::assertSent(fn (Request $request) => $request->url() === 'https://hub.test/api/discord'
        && $request->data() === [
            'webhook_url' => $this->guild->discord_webhook_url,
            'content' => "Опубликован новый пост гильдии.\n{$url}",
        ]);
});

it('sends only the predefined Telegram message for an authorized test request', function (array $payload) {
    $url = 'http://admin.gg-hub.test/api/v1/testing/telegram';
    $admin = User::factory()->create();
    $this->actingAs($admin)->postJson($url)->assertForbidden();
    Http::assertNothingSent();
    $group = PermissionGroup::create(['name' => 'Администрирование']);
    $admin->directPermissions()->attach($group->permissions()->create([
        'name' => 'Администрирование',
        'slug' => 'admnistrirovanie',
    ]));
    $this->actingAs($admin->fresh())->postJson($url, $payload)->assertOk();

    assertTelegramHubMessages(['Тестовое сообщение для проверки отправки в Telegram.']);
})->with([
    'current client' => [[]],
    'older client with custom text' => [['message' => 'Mage player@example.test /guilds/28/roster/872']],
]);
