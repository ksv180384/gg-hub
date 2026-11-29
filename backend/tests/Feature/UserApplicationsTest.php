<?php

use Domains\Access\Enums\PermissionScope;
use Domains\Access\Models\Permission;
use Domains\Access\Models\PermissionGroup;
use Domains\Character\Models\Character;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Guild\Models\Guild;
use Domains\Guild\Models\GuildApplication;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;

uses(LazilyRefreshDatabase::class);

/** @return array{Guild, Character, Character} */
function makeUserApplicationsContext(string $gameSlug, User $user, User $otherUser): array
{
    $game = Game::create(['name' => $gameSlug, 'slug' => $gameSlug]);
    $locale = Localization::create(['game_id' => $game->id, 'code' => 'ru', 'name' => 'Russian']);
    $server = Server::create([
        'game_id' => $game->id,
        'localization_id' => $locale->id,
        'name' => 'North',
        'slug' => 'north',
    ]);
    $context = ['game_id' => $game->id, 'localization_id' => $locale->id, 'server_id' => $server->id];

    return [
        Guild::create($context + ['name' => $gameSlug, 'slug' => $gameSlug, 'owner_id' => $user->id]),
        Character::create($context + ['name' => 'Mage', 'user_id' => $user->id]),
        Character::create($context + ['name' => 'Ranger', 'user_id' => $otherUser->id]),
    ];
}

it('requires authentication to list applications', function () {
    $this->getJson('/api/v1/user/applications?state=active')->assertUnauthorized();
});

it('includes the game slug on the public guild application form', function () {
    [$guild] = makeUserApplicationsContext('tl', User::factory()->create(), User::factory()->create());
    $guild->update(['slug' => 'nomads']);

    $this->getJson("/api/v1/guilds/{$guild->id}/application-form")
        ->assertOk()
        ->assertJsonPath('slug', 'nomads')
        ->assertJsonPath('game.slug', 'tl');
});

it('rejects invalid application state filters', function (string $query) {
    $this->actingAs(User::factory()->create())
        ->getJson('/api/v1/user/applications?'.$query)
        ->assertUnprocessable()
        ->assertJsonValidationErrors('state');
})->with(['state=pending', 'state=', 'state%5B%5D=active']);

it('filters applications of all the user’s characters before ordering and paginating', function () {
    $user = User::factory()->create();
    $otherUser = User::factory()->create();
    $applications = [];
    foreach ([
        'first' => ['pending' => 3, 'approved' => 2, 'rejected' => 2],
        'second' => ['invitation' => 3, 'revoked' => 2, 'withdrawn' => 1],
    ] as $gameSlug => $dates) {
        [$guild, $character, $otherCharacter] = makeUserApplicationsContext($gameSlug, $user, $otherUser);
        foreach ($dates as $status => $day) {
            $application = new GuildApplication([
                'guild_id' => $guild->id,
                'character_id' => $character->id,
                'form_data' => [],
                'status' => $status,
            ]);
            $application->created_at = "2026-01-0{$day} 12:00:00";
            $application->save();
            $applications[$status] = $application->id;
        }
        GuildApplication::create([
            'guild_id' => $guild->id,
            'character_id' => $otherCharacter->id,
            'invited_by_character_id' => $character->id,
            'form_data' => [],
            'status' => $gameSlug === 'first' ? 'invitation' : 'revoked',
        ]);
    }

    $url = '/api/v1/user/applications';
    $this->actingAs($user);
    $all = $this->getJson($url)->assertOk()->assertJsonPath('meta.total', 6)->assertJsonPath('meta.per_page', 20);
    $statuses = ['invitation', 'pending', 'revoked', 'rejected', 'approved', 'withdrawn'];
    expect(array_column($all->json('data'), 'status'))->toBe($statuses);
    expect(array_column($all->json('data'), 'id'))->toBe(array_map(fn ($status) => $applications[$status], $statuses));

    foreach ([
        ['active', 1, 1, 2, ['invitation']],
        ['active', 2, 1, 2, ['pending']],
        ['closed', 1, 2, 4, ['revoked', 'rejected']],
        ['closed', 2, 2, 4, ['approved', 'withdrawn']],
    ] as [$state, $page, $perPage, $total, $pageStatuses]) {
        $response = $this->getJson($url.'?'.http_build_query(['state' => $state, 'page' => $page, 'per_page' => $perPage]))
            ->assertOk()
            ->assertJsonPath('meta.current_page', $page)
            ->assertJsonPath('meta.last_page', 2)
            ->assertJsonPath('meta.per_page', $perPage)
            ->assertJsonPath('meta.total', $total);
        expect(array_column($response->json('data'), 'id'))->toBe(array_map(fn ($status) => $applications[$status], $pageStatuses));
    }

    $this->getJson($url.'/active-count')->assertOk()->assertJsonPath('data.count', 2);
});

it('reports the origin of past applications only when their surviving data identifies it', function () {
    $officer = User::factory()->create();
    $recipient = User::factory()->create();
    [$guild, $inviter, $target] = makeUserApplicationsContext('history', $officer, $recipient);
    $defaults = ['guild_id' => $guild->id, 'character_id' => $target->id, 'form_data' => []];
    $apply = fn (array $data): int => GuildApplication::create($data + $defaults)->id;
    $invitation = ['invited_by_character_id' => $inviter->id, 'reviewed_by' => $recipient->id];
    $acceptedInvitation = $apply(['status' => 'approved'] + $invitation);
    $shadowInvitation = $apply(['status' => 'rejected', 'shadow_invited_by_user_id' => $officer->id] + $invitation);
    $expected = [
        $acceptedInvitation => 'invitation',
        $shadowInvitation => 'invitation',
        $apply(['status' => 'approved', 'reviewed_by' => $officer->id]) => 'application',
        $apply(['status' => 'rejected', 'form_data' => [1 => 'Healer']]) => 'application',
        $apply(['status' => 'approved']) => null,
        $apply(['status' => 'pending']) => 'application',
        $apply(['status' => 'withdrawn']) => 'application',
        $apply(['status' => 'invitation']) => 'invitation',
        $apply(['status' => 'revoked']) => 'invitation',
    ];

    $url = '/api/v1/user/applications';
    $data = $this->actingAs($recipient)->getJson($url)->assertOk()
        ->assertJsonCount(count($expected), 'data')
        ->assertJsonStructure(['data' => ['*' => ['kind']]])
        ->json('data');
    $kinds = array_column($data, 'kind', 'id');
    ksort($kinds);
    expect($kinds)->toBe($expected);

    $inviter->delete();
    $history = $this->getJson($url.'?state=closed')->assertOk()->assertJsonStructure(['data' => ['*' => ['kind']]])
        ->collect('data')->keyBy('id');
    expect($history[$acceptedInvitation]['invited_by_character_id'])->toBeNull()
        ->and($history[$acceptedInvitation]['kind'])->toBeNull()
        ->and($history[$shadowInvitation]['invited_by_character_id'])->toBeNull()
        ->and($history[$shadowInvitation]['kind'])->toBe('invitation');
});

it('leaves an empty reviewed record unclassified without a known loaded character owner', function () {
    $application = new GuildApplication(['status' => 'approved', 'character_id' => 1, 'reviewed_by' => 2]);
    $this->expectsDatabaseQueryCount(0);

    expect($application->kind())->toBeNull();
    $application->setRelation('character', new Character);
    expect($application->kind())->toBeNull();
});

function grantGuildApplicationListAccess(Guild $guild, Character $leader): void
{
    $group = PermissionGroup::create(['scope' => PermissionScope::Guild, 'name' => 'Заявки', 'slug' => 'applications']);
    Permission::create([
        'scope' => PermissionScope::Guild,
        'name' => 'Просмотр заявок в гильдию',
        'slug' => 'prosmotr-zaiavok-v-gildiiu',
        'permission_group_id' => $group->id,
    ]);
    $guild->update(['leader_character_id' => $leader->id]);
    $guild->members()->create(['character_id' => $leader->id]);
}

it('filters guild records by their reported origin before pagination and combines the other list filters', function () {
    $officer = User::factory()->create();
    $recipient = User::factory()->create();
    [$guild, $leader, $target] = makeUserApplicationsContext('guild-records', $officer, $recipient);
    [$otherGuild] = makeUserApplicationsContext('other-guild', $officer, $recipient);
    grantGuildApplicationListAccess($guild, $leader);

    $record = function (string $status, array $attributes = []) use ($guild, $target): int {
        static $second = 0;
        $record = new GuildApplication($attributes + [
            'status' => $status,
            'guild_id' => $guild->id,
            'character_id' => $target->id,
            'form_data' => [],
        ]);
        $record->created_at = now()->startOfDay()->addSeconds(++$second);
        $record->save();

        return $record->id;
    };
    $pending = $record('pending');
    $invited = $record('invitation');
    $withdrawn = $record('withdrawn');
    $revoked = $record('revoked');
    $acceptedInvite = $record('approved', ['invited_by_character_id' => $leader->id]);
    $acceptedRequest = $record('approved', ['reviewed_by' => $officer->id]);
    $withObjectAnswers = $record('rejected', ['form_data' => [17 => 'Healer']]);
    $withArrayAnswers = $record('rejected', ['form_data' => ['Tank'], 'character_id' => $leader->id]);
    $shadowInvite = $record('rejected', ['shadow_invited_by_user_id' => $officer->id, 'form_data' => [3 => 'Mage']]);
    $unknown = $record('approved', ['form_data' => (object) []]);
    $selfReviewed = $record('rejected', ['reviewed_by' => $recipient->id]);
    $record('revoked', ['guild_id' => $otherGuild->id]);
    $record('pending', ['guild_id' => $otherGuild->id]);

    $url = "/api/v1/guilds/{$guild->id}/applications";
    $this->actingAs($officer);
    $all = $this->getJson($url)->assertOk()->assertJsonPath('meta.total', 11)->collect('data')->keyBy('id');
    expect($all[$unknown]['kind'])->toBeNull()->and($all[$selfReviewed]['kind'])->toBeNull();

    foreach ([
        'invitation' => [$shadowInvite, $acceptedInvite, $revoked, $invited],
        'application' => [$withArrayAnswers, $withObjectAnswers, $acceptedRequest, $withdrawn, $pending],
    ] as $kind => $ids) {
        $pages = array_chunk($ids, 2);
        foreach ($pages as $index => $expectedIds) {
            $query = http_build_query(['kind' => $kind, 'page' => $index + 1, 'per_page' => 2]);
            $data = $this->getJson($url.'?'.$query)->assertOk()
                ->assertJsonPath('meta.total', count($ids))
                ->assertJsonPath('meta.last_page', count($pages))
                ->assertJsonPath('meta.current_page', $index + 1)
                ->json('data');
            expect(array_column($data, 'id'))->toBe($expectedIds)
                ->and(array_unique(array_column($data, 'kind')))->toBe([$kind]);
        }
    }

    $this->getJson($url.'?kind=application&status=rejected&character_name=ang')->assertOk()
        ->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.id', $withObjectAnswers);
    $this->getJson($url.'?status=rejected&character_name=ang&kind=invitation')->assertOk()
        ->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.id', $shadowInvite);
    $this->getJson($url.'?kind=invitation&status=pending')->assertOk()->assertJsonCount(0, 'data');
});

it('validates guild application kinds and limits filtered lists to authorized guild members', function () {
    $officer = User::factory()->create();
    $recipient = User::factory()->create();
    [$guild, $leader, $target] = makeUserApplicationsContext('guild-access', $officer, $recipient);
    grantGuildApplicationListAccess($guild, $leader);
    $url = "/api/v1/guilds/{$guild->id}/applications";

    $this->getJson($url.'?kind=application')->assertUnauthorized();
    $this->actingAs($recipient)->getJson($url.'?kind=invitation')->assertNotFound();
    $guild->members()->create(['character_id' => $target->id]);
    $this->getJson($url.'?kind=invitation')->assertForbidden();
    $this->actingAs($officer);
    foreach (['kind=pending', 'kind%5B%5D=application'] as $query) {
        $this->getJson($url.'?'.$query)->assertUnprocessable()->assertJsonValidationErrors('kind');
    }
});
