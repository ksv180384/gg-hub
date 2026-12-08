<?php

use Domains\Access\Models\PermissionGroup;
use Domains\Character\Models\Character;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Guild\Models\Guild;
use Domains\Guild\Models\GuildApplication;
use Domains\Guild\Models\GuildApplicationComment;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

beforeEach(function () {
    Http::fake();
    $this->freezeTime();
    $this->url = 'http://admin.gg-hub.local/api/v1/admin/application-comments';
    $this->admin = User::factory()->create();
    $this->group = PermissionGroup::create(['name' => 'Application moderation']);
    $adminAccess = $this->group->permissions()->create(['name' => 'Administration', 'slug' => 'admnistrirovanie']);
    $this->admin->directPermissions()->attach($adminAccess);

    $game = Game::create(['name' => 'Game', 'slug' => 'game']);
    $locale = Localization::create(['game_id' => $game->id, 'name' => 'Russian', 'code' => 'ru']);
    $server = Server::create([
        'game_id' => $game->id, 'localization_id' => $locale->id, 'name' => 'North', 'slug' => 'north',
    ]);
    $world = ['game_id' => $game->id, 'localization_id' => $locale->id, 'server_id' => $server->id];
    $author = User::factory()->create(['name' => 'Scout']);
    $character = Character::create($world + ['user_id' => $author->id, 'name' => 'Fox']);
    $applicant = Character::create($world + ['user_id' => $this->admin->id, 'name' => 'Mage']);
    $guild = Guild::create($world + ['name' => 'Guard', 'slug' => 'guard', 'owner_id' => $this->admin->id]);
    $this->application = GuildApplication::create([
        'guild_id' => $guild->id, 'character_id' => $applicant->id, 'status' => 'pending', 'form_data' => [],
    ]);
    $this->fields = [
        'guild_application_id' => $this->application->id,
        'user_id' => $author->id,
        'character_id' => $character->id,
    ];
});

it('searches and filters application comments before pagination and links the actual author', function () {
    $this->actingAs($this->admin);
    $visible = GuildApplicationComment::create($this->fields + ['body' => '90%_! progress']);
    $hidden = GuildApplicationComment::create($this->fields + ['body' => 'Second message', 'is_hidden' => true]);
    $deleted = GuildApplicationComment::create($this->fields + ['body' => 'Deleted', 'is_hidden' => true]);
    $deleted->delete();
    $other = GuildApplication::create([
        'guild_id' => $this->application->guild_id, 'character_id' => $this->fields['character_id'],
        'status' => 'invitation', 'form_data' => [],
    ]);
    $otherHidden = GuildApplicationComment::create([
        'guild_application_id' => $other->id, 'body' => 'Different discussion', 'is_hidden' => true,
    ] + $this->fields);

    foreach ([
        [['search' => '%_!'], [$visible->id]],
        [['status' => 'visible'], [$visible->id]],
        [['search' => 'Fox', 'status' => 'hidden'], [$otherHidden->id, $hidden->id]],
        [['search' => 'Scout', 'status' => 'hidden', 'application_id' => $this->application->id], [$hidden->id]],
        [['status' => 'deleted'], [$deleted->id]],
        [['search' => 'missing'], []],
    ] as [$filters, $ids]) {
        $response = $this->getJson($this->url.'?'.http_build_query($filters))->assertOk();
        expect(array_column($response->json('data'), 'id'))->toBe($ids);
        expect($response->json('meta.total'))->toBe(count($ids));
    }

    $this->getJson($this->url.'?per_page=1&page=2')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $deleted->id)
        ->assertJsonPath('data.0.is_deleted', true)
        ->assertJsonPath('data.0.author_name', 'Fox')
        ->assertJsonPath('data.0.user_id', $this->fields['user_id'])
        ->assertJsonPath('data.0.guild_name', 'Guard')
        ->assertJsonPath('data.0.application_id', $this->application->id)
        ->assertJsonPath('meta.total', 4);
});

it('validates filters and limits access to the application moderation list', function () {
    $this->getJson($this->url)->assertUnauthorized();
    $this->actingAs(User::factory()->create())->getJson($this->url)->assertForbidden();
    $this->actingAs($this->admin)->getJson($this->url.'?'.http_build_query([
        'application_id' => 0, 'status' => 'unknown', 'search' => ['invalid'],
    ]))->assertUnprocessable()->assertJsonValidationErrors(['application_id', 'status', 'search']);
});

it('requires the matching permission and reason for moderation decisions', function () {
    $comment = GuildApplicationComment::create($this->fields + ['body' => 'Moderate this']);
    $url = $this->url.'/'.$comment->id;
    $this->actingAs($this->admin);
    $this->postJson($url.'/hide', ['reason' => 'Spam'])->assertForbidden();
    $this->postJson($url.'/unhide')->assertForbidden();
    $this->deleteJson($url, ['reason' => 'Spam'])->assertForbidden();

    $hide = $this->group->permissions()->create(['name' => 'Hide', 'slug' => 'skryvat-kommentarii']);
    $this->admin->directPermissions()->attach($hide);
    $this->actingAs($this->admin->fresh());
    $this->postJson($url.'/hide', ['reason' => '   '])->assertUnprocessable()->assertJsonValidationErrors('reason');
    $this->postJson($url.'/hide', ['reason' => 'Spam'])->assertOk()
        ->assertJsonPath('hidden_reason', 'Spam')->assertJsonPath('is_hidden', true);
    $this->postJson($url.'/unhide')->assertOk()->assertJsonPath('is_hidden', false)->assertJsonPath('hidden_reason', null);
    $this->deleteJson($url, ['reason' => 'Spam'])->assertForbidden();

    $delete = $this->group->permissions()->create(['name' => 'Delete', 'slug' => 'udaliat-kommentarii']);
    $this->admin->directPermissions()->attach($delete);
    $this->actingAs($this->admin->fresh());
    $this->deleteJson($url, ['reason' => str_repeat('a', 1001)])->assertUnprocessable()->assertJsonValidationErrors('reason');
    $this->deleteJson($url, ['reason' => 'Spam'])->assertOk();
    $this->assertSoftDeleted($comment);
    $this->getJson($this->url.'?status=deleted')->assertOk()->assertJsonPath('data.0.delete_reason', 'Spam');
});
