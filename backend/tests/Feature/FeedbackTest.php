<?php

use App\Actions\Notification\SendAdminTelegramNotificationAction;
use Domains\Access\Models\PermissionGroup;
use Domains\Feedback\Models\FeedbackMessage;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

beforeEach(function () {
    config([
        'app.domains' => ['gg-hub.test'],
        'logging.notifications_channel' => 'notification-hub',
        'logging.channels.notification-hub.url' => 'https://hub.test',
        'logging.channels.notification-hub.token' => 'test-token',
    ]);
    Http::preventStrayRequests();
    $this->hubResponses = Http::fakeSequence('https://hub.test/api/notifications')
        ->whenEmpty(Http::response([], 202));
});

function createFeedbackAdmin(): User
{
    $group = PermissionGroup::create(['name' => 'Администрирование']);
    $permission = $group->permissions()->create(['name' => 'Администрирование', 'slug' => 'admnistrirovanie']);
    $admin = User::factory()->create();
    $admin->directPermissions()->attach($permission);

    return $admin;
}

it('saves feedback under the signed-in account and sends one private-content-free alert', function () {
    $author = User::factory()->create();
    $message = str_repeat('я', 4000);

    $id = $this->actingAs($author)->postJson('/api/v1/feedback', [
        'user_id' => $author->id + 1,
        'message' => "  {$message}  ",
    ])->assertCreated()->json('data.id');

    $this->assertDatabaseHas('feedback_messages', ['id' => $id, 'user_id' => $author->id, 'message' => $message]);
    Http::assertSentCount(1);
    Http::assertSent(fn (Request $request) => $request->url() === 'https://hub.test/api/notifications'
        && str_contains($request['message'], "Новое обращение №{$id} от пользователя №{$author->id}")
        && ! str_contains($request['message'], $message));
});

it('keeps the submission available when the notification service is unavailable', function () {
    $this->hubResponses->push([], 503);
    $this->actingAs(User::factory()->create())
        ->postJson('/api/v1/feedback', ['message' => 'Сохраните моё обращение'])
        ->assertCreated();

    $this->assertDatabaseHas('feedback_messages', ['message' => 'Сохраните моё обращение']);
    Http::assertSentCount(1);
});

it('rejects invalid feedback before saving or notifying', function (array $payload) {
    $this->actingAs(User::factory()->create())->postJson('/api/v1/feedback', $payload)
        ->assertUnprocessable()->assertJsonValidationErrors('message');
    $this->assertDatabaseCount('feedback_messages', 0);
    Http::assertNothingSent();
})->with([
    'missing' => [[]],
    'blank' => [['message' => " \n\t "]],
    'array' => [['message' => ['текст']]],
    'too long' => [['message' => str_repeat('я', 4001)]],
]);

it('requires login to submit or read and restricts the inbox to administrators on the admin host', function () {
    $inbox = 'http://admin.gg-hub.test/api/v1/admin/feedback';
    $this->postJson('/api/v1/feedback', ['message' => 'текст'])->assertUnauthorized();
    $this->getJson($inbox)->assertUnauthorized();
    $this->actingAs(User::factory()->create())->getJson($inbox)->assertForbidden();
    $this->actingAs(createFeedbackAdmin())->getJson('http://gg-hub.test/api/v1/admin/feedback')->assertForbidden();
    $this->getJson($inbox)->assertOk()->assertJsonCount(0, 'data');
    Http::assertNothingSent();
});

it('limits submissions per account without notifying for a rejected request', function () {
    $this->mock(SendAdminTelegramNotificationAction::class)
        ->shouldReceive('__invoke')->times(6);
    $this->actingAs(User::factory()->create());
    $payload = ['message' => 'Сообщение'];
    foreach (range(1, 5) as $number) {
        $this->postJson('/api/v1/feedback', $payload)->assertCreated();
    }
    $this->postJson('/api/v1/feedback', $payload)->assertTooManyRequests();
    $this->actingAs(User::factory()->create())->postJson('/api/v1/feedback', $payload)->assertCreated();
    $this->assertDatabaseCount('feedback_messages', 6);
});

it('returns newest submissions first and continues from the cursor while new messages arrive', function () {
    $this->actingAs(createFeedbackAdmin());
    $author = User::factory()->create();
    $deletedAuthor = User::factory()->create();
    $oldest = FeedbackMessage::create(['user_id' => $deletedAuthor->id, 'message' => 'Первое обращение']);
    $deletedAuthor->delete();
    $ids = [];
    foreach (range(1, 20) as $number) {
        $ids[] = FeedbackMessage::create(['user_id' => $author->id, 'message' => "Сообщение {$number}"])->id;
    }

    $url = 'http://admin.gg-hub.test/api/v1/admin/feedback';
    $first = $this->getJson($url)->assertOk()
        ->assertJsonPath('data.0.user.email', $author->email)
        ->assertJsonPath('data.0.user.name', $author->name)
        ->assertJsonPath('data.0.message', 'Сообщение 20');
    expect(array_column($first->json('data'), 'id'))->toBe(array_reverse($ids));

    FeedbackMessage::create(['user_id' => $author->id, 'message' => 'Новое обращение']);
    $this->getJson($url.'?cursor='.urlencode($first->json('meta.next_cursor')))
        ->assertOk()->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $oldest->id)
        ->assertJsonPath('data.0.user', null)
        ->assertJsonPath('meta.next_cursor', null);
});
