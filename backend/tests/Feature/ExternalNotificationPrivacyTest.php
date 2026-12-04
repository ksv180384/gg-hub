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

    $this->guild = (new Guild)->forceFill([
        'id' => 28,
        'name' => 'PrivateMage',
        'discord_webhook_url' => 'https://discord.test/api/webhooks/1/test',
        'discord_notify_poll_started' => true,
        'discord_notify_post_published' => true,
    ])->setRelation('game', new Game(['slug' => 'game']));
});

dataset('external notification titles', [
    'clean' => ['Тактика на осаду', '«Тактика на осаду»'],
    'mixed' => ['Тактика PrivateMage на осаду player@example.test /users/791', '«Тактика на осаду»'],
    'private only' => ['PrivateMage player@example.test https://gg-hub.test/characters/872', null],
]);

it('sends the sanitized poll title and guild link to both channels', function (string $title, ?string $expectedTitle) {
    User::factory()->create(['name' => 'PrivateMage', 'email' => 'player@example.test']);
    $poll = (new Poll)->forceFill(['id' => 45, 'title' => $title])
        ->setRelation('guild', $this->guild);
    app(SendPollNotificationAction::class)->pollCreated($poll);

    $label = $expectedTitle ?? '№45';
    $message = "Создано голосование {$label}.\nhttps://game.gg-hub.test/guilds/28/polls";
    Http::assertSentCount(2);
    assertTelegramHubMessages([$message]);
    Http::assertSent(fn (Request $request) => $request->url() === 'https://hub.test/api/discord'
        && $request->data() === ['webhook_url' => $this->guild->discord_webhook_url, 'content' => $message]);
})->with('external notification titles');

it('sends cleaned post titles on creation, editing and publication', function (string $title, ?string $expectedTitle) {
    User::factory()->create(['name' => 'PrivateMage', 'email' => 'player@example.test']);
    $post = (new Post)->forceFill([
        'id' => 52,
        'guild_id' => 28,
        'user_id' => 791,
        'character_id' => 872,
        'title' => $title,
        'body' => 'PrivateMage player@example.test',
        'status_guild' => 'published',
    ])->setRelation('guild', $this->guild);
    $action = app(SendPostOrCommentNotificationAction::class);
    $action->postCreated($post);
    $action->postUpdated($post);

    $label = $expectedTitle ?? '№52';
    $url = 'https://game.gg-hub.test/guilds/28/posts/52';
    Http::assertSentCount(3);
    assertTelegramHubMessages([
        "Создан пост {$label}.\n{$url}",
        "Отредактирован пост {$label}.\n{$url}",
    ]);
    Http::assertSent(fn (Request $request) => $request->url() === 'https://hub.test/api/discord'
        && $request->data() === [
            'webhook_url' => $this->guild->discord_webhook_url,
            'content' => "В журнале гильдии опубликован пост {$label}.\n{$url}",
        ]);
})->with('external notification titles');

it('uses the post number for an untitled post and waits for guild approval before notifying Discord', function () {
    $post = (new Post)->forceFill([
        'id' => 52,
        'guild_id' => 28,
        'title' => null,
        'body' => 'PrivateMage player@example.test',
        'status_guild' => 'pending',
    ])->setRelation('guild', $this->guild);

    $action = app(SendPostOrCommentNotificationAction::class);
    $action->postCreated($post);
    $url = 'https://game.gg-hub.test/guilds/28/posts/52';
    Http::assertSentCount(1);
    assertTelegramHubMessages(["Создан пост №52.\n{$url}"]);

    $post->status_guild = 'published';
    $action->postPublishedInGuild($post);
    Http::assertSentCount(2);
    Http::assertSent(fn (Request $request) => $request->url() === 'https://hub.test/api/discord'
        && $request->data() === [
            'webhook_url' => $this->guild->discord_webhook_url,
            'content' => "В журнале гильдии опубликован пост №52.\n{$url}",
        ]);
});

it('sends only the cleaned Telegram test text for an authorized request', function (array $payload, ?string $expected) {
    $url = 'http://admin.gg-hub.test/api/v1/testing/telegram';
    $admin = User::factory()->create(['name' => 'Mage']);
    $this->actingAs($admin)->postJson($url)->assertForbidden();
    Http::assertNothingSent();
    $group = PermissionGroup::create(['name' => 'Администрирование']);
    $admin->directPermissions()->attach($group->permissions()->create([
        'name' => 'Администрирование',
        'slug' => 'admnistrirovanie',
    ]));
    $this->actingAs($admin->fresh());
    $this->postJson($url, ['message' => str_repeat('а', 4001)])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('message');
    Http::assertNothingSent();
    $this->postJson($url, $payload)->assertOk();

    assertTelegramHubMessages([$expected ?? 'Тестовое сообщение для проверки отправки в Telegram.']);
})->with([
    'no custom text' => [[], null],
    'private text only' => [['message' => 'Mage player@example.test /guilds/28/roster/872'], null],
    'mixed' => [['message' => 'Сбор Mage player@example.test /characters/872 в 20:00'], 'Сбор в 20:00'],
    'unrelated text' => [['message' => 'Готовность  100%'], 'Готовность  100%'],
]);
