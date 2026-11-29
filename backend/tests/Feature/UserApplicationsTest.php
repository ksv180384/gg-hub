<?php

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
