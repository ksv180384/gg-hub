<?php

use App\Actions\Server\MergeServersAction;
use App\Services\ConstantPartyChatSocketBroadcaster;
use Domains\Character\Models\Character;
use Domains\ConstantParty\Models\ConstantParty;
use Domains\ConstantParty\Models\ConstantPartyChatMessage;
use Domains\ConstantParty\Models\ConstantPartyChatMessageReceipt;
use Domains\ConstantParty\Models\ConstantPartyChatSocketToken;
use Domains\ConstantParty\Models\ConstantPartyFormerMember;
use Domains\ConstantParty\Models\ConstantPartyInvitation;
use Domains\ConstantParty\Models\ConstantPartyMember;
use Domains\ConstantParty\Models\ConstantPartyStorageItem;
use Domains\ConstantParty\Models\ConstantPartyStorageItemGrant;
use Domains\ConstantParty\Models\ConstantPartyStorageItemTier;
use Domains\ConstantParty\Models\ConstantPartyStorageLog;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Guild\Models\Guild;
use Domains\Notification\Models\Notification;
use Domains\User\Models\User;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

use function Pest\Laravel\actingAs;

uses(RefreshDatabase::class);

function seedConstantPartyContext(): array
{
    $leaderUser = User::factory()->create();
    $memberUser = User::factory()->create();

    $game = Game::query()->create([
        'name' => 'Test Game',
        'slug' => 'test-game',
        'is_active' => true,
    ]);
    $loc = Localization::query()->create([
        'game_id' => $game->id,
        'code' => 'en',
        'name' => 'English',
        'is_active' => true,
    ]);
    $server = Server::query()->create([
        'game_id' => $game->id,
        'localization_id' => $loc->id,
        'name' => 'Server A',
        'slug' => 'server-a',
        'is_active' => true,
    ]);
    $otherServer = Server::query()->create([
        'game_id' => $game->id,
        'localization_id' => $loc->id,
        'name' => 'Server B',
        'slug' => 'server-b',
        'is_active' => true,
    ]);

    $leader = Character::query()->create([
        'user_id' => $leaderUser->id,
        'game_id' => $game->id,
        'localization_id' => $loc->id,
        'server_id' => $server->id,
        'name' => 'Leader',
        'use_profile_avatar' => false,
        'is_main' => true,
    ]);
    $member = Character::query()->create([
        'user_id' => $memberUser->id,
        'game_id' => $game->id,
        'localization_id' => $loc->id,
        'server_id' => $server->id,
        'name' => 'Member',
        'use_profile_avatar' => false,
        'is_main' => true,
    ]);
    $otherServerCharacter = Character::query()->create([
        'user_id' => $memberUser->id,
        'game_id' => $game->id,
        'localization_id' => $loc->id,
        'server_id' => $otherServer->id,
        'name' => 'Other Server',
        'use_profile_avatar' => false,
        'is_main' => false,
    ]);

    return compact('leaderUser', 'memberUser', 'game', 'loc', 'server', 'otherServer', 'leader', 'member', 'otherServerCharacter');
}

it('creates constant party with selected character as leader', function () {
    $ctx = seedConstantPartyContext();

    $response = actingAs($ctx['leaderUser'])
        ->postJson('/api/v1/constant-parties', [
            'game_id' => $ctx['game']->id,
            'name' => 'Static Squad',
            'leader_character_id' => $ctx['leader']->id,
        ])
        ->assertCreated()
        ->assertJsonPath('data.name', 'Static Squad')
        ->assertJsonPath('data.leader_character_id', $ctx['leader']->id);

    $partyId = $response->json('data.id');

    expect(ConstantPartyMember::query()
        ->where('constant_party_id', $partyId)
        ->where('character_id', $ctx['leader']->id)
        ->where('role', ConstantPartyMember::ROLE_LEADER)
        ->where('can_manage_storage', true)
        ->exists())->toBeTrue();
});

it('does not invite character from another server', function () {
    $ctx = seedConstantPartyContext();

    $partyId = actingAs($ctx['leaderUser'])
        ->postJson('/api/v1/constant-parties', [
            'game_id' => $ctx['game']->id,
            'name' => 'Static Squad',
            'leader_character_id' => $ctx['leader']->id,
        ])
        ->json('data.id');

    actingAs($ctx['leaderUser'])
        ->postJson("/api/v1/constant-parties/{$partyId}/invitations", [
            'character_id' => $ctx['otherServerCharacter']->id,
        ])
        ->assertUnprocessable();
});

it('searches invite candidates only on constant party server', function () {
    $ctx = seedConstantPartyContext();
    $shadow = Character::create([
        ...$ctx['member']->only(['game_id', 'localization_id', 'server_id']),
        'name' => $ctx['member']->name,
    ]);

    $partyId = actingAs($ctx['leaderUser'])
        ->postJson('/api/v1/constant-parties', [
            'game_id' => $ctx['game']->id,
            'name' => 'Static Squad',
            'leader_character_id' => $ctx['leader']->id,
        ])
        ->json('data.id');

    actingAs($ctx['leaderUser'])
        ->getJson("/api/v1/constant-parties/{$partyId}/invitations/candidates?query=Member")
        ->assertSuccessful()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $ctx['member']->id);

    actingAs($ctx['leaderUser'])
        ->postJson("/api/v1/constant-parties/{$partyId}/invitations", ['character_id' => $shadow->id])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('character_id');

    actingAs($ctx['leaderUser'])
        ->getJson("/api/v1/constant-parties/{$partyId}/invitations/candidates?query=Other")
        ->assertSuccessful()
        ->assertJsonCount(0, 'data');
});

it('accepts invitation and creates member notification', function () {
    $ctx = seedConstantPartyContext();

    $partyId = actingAs($ctx['leaderUser'])
        ->postJson('/api/v1/constant-parties', [
            'game_id' => $ctx['game']->id,
            'name' => 'Static Squad',
            'leader_character_id' => $ctx['leader']->id,
        ])
        ->json('data.id');

    $invitationId = actingAs($ctx['leaderUser'])
        ->postJson("/api/v1/constant-parties/{$partyId}/invitations", [
            'character_id' => $ctx['member']->id,
        ])
        ->assertCreated()
        ->json('data.id');

    expect(Notification::query()->where('user_id', $ctx['memberUser']->id)->count())->toBe(1);

    actingAs($ctx['memberUser'])
        ->postJson("/api/v1/constant-parties/invitations/{$invitationId}/accept")
        ->assertSuccessful()
        ->assertJsonPath('data.status', 'accepted');

    expect(Notification::query()->where('user_id', $ctx['leaderUser']->id)->count())->toBe(1);

    expect(ConstantPartyMember::query()
        ->where('constant_party_id', $partyId)
        ->where('character_id', $ctx['member']->id)
        ->exists())->toBeTrue();
});

it('allows simultaneous memberships with independent roles, invitations, access and departures', function () {
    $ctx = seedPartyWithShadow();
    $character = $ctx['member'];
    $other = actingAs($ctx['memberUser'])->postJson('/api/v1/constant-parties', [
        'name' => 'Second', 'leader_character_id' => $character->id, 'game_id' => $ctx['game']->id,
    ])->assertCreated()->json('data.id');
    $invitations = $ctx['url'].'/invitations';
    actingAs($ctx['leaderUser'])->getJson($invitations.'/candidates?query=Member')->assertOk()->assertJsonPath('data.0.id', $character->id);
    $invite = $this->postJson($invitations, ['character_id' => $character->id])->assertCreated()->json('data.id');
    $accept = "/api/v1/constant-parties/invitations/{$invite}/accept";
    actingAs($ctx['memberUser'])->postJson($accept)->assertOk();
    $this->postJson($accept)->assertUnprocessable();
    $this->getJson('/api/v1/constant-parties?game_id='.$ctx['game']->id)->assertOk()->assertJsonCount(2, 'data');
    $this->getJson($ctx['url'].'/storage/context')->assertOk()->assertJsonPath('data.can_manage_storage', false);
    $this->getJson("/api/v1/constant-parties/{$other}/storage/context")->assertOk()->assertJsonPath('data.can_manage_storage', true);
    actingAs($ctx['leaderUser'])->postJson($invitations, ['character_id' => $character->id])->assertUnprocessable();
    $this->getJson($invitations.'/candidates?query=Member')->assertOk()->assertJsonCount(0, 'data');
    $membership = $ctx['party']->members()->where('character_id', $character->id)->sole();
    actingAs($ctx['memberUser'])->deleteJson($ctx['url'].'/members/'.$membership->id)->assertNoContent();
    $this->getJson($ctx['url'].'/storage/context')->assertForbidden();
    $this->getJson("/api/v1/constant-parties/{$other}/storage/context")->assertOk();
    $this->assertDatabaseHas('constant_party_former_members', ['constant_party_id' => $ctx['party']->id, 'character_id' => $character->id]);
    $this->assertDatabaseMissing('constant_party_former_members', ['constant_party_id' => $other, 'character_id' => $character->id]);
});

it('supports previously shared cards and transfers claim control when its owning party departs', function (bool $dissolve) {
    $ctx = seedPartyWithShadow();
    $shadow = $ctx['shadow'];
    $payload = ['name' => 'Second', 'leader_character_id' => $ctx['leader']->id, 'game_id' => $ctx['game']->id];
    $other = actingAs($ctx['leaderUser'])->postJson('/api/v1/constant-parties', $payload)->assertCreated()->json('data.id');
    $base = "/api/v1/constant-parties/{$other}/shadow-members";
    $memberId = ConstantParty::findOrFail($other)->members()->create([
        'character_id' => $shadow->id, 'joined_at' => now(),
    ])->id;
    $this->postJson($base.'/'.$shadow->id.'/link')->assertNotFound();
    $link = $this->postJson($ctx['linkUrl'])->assertCreated()->json('path');

    $this->deleteJson($dissolve ? $ctx['url'] : $ctx['url'].'/members/'.$ctx['shadowMember']->id)->assertNoContent();
    $this->assertDatabaseHas('characters', ['id' => $shadow->id, 'shadow_party_id' => $other, 'shadow_archived_at' => null]);
    $this->assertDatabaseHas('constant_party_members', ['id' => $memberId, 'character_id' => $shadow->id]);
    $this->postJson($ctx['claimUrl'].'/preview', ['token' => parse_url($link, PHP_URL_FRAGMENT)])->assertGone();
    $this->postJson($base.'/'.$shadow->id.'/link')->assertCreated();
    $this->deleteJson("/api/v1/constant-parties/{$other}/members/{$memberId}")->assertNoContent();
    expect($shadow->fresh()->shadow_archived_at)->not->toBeNull();
})->with(['leave' => false, 'dissolve' => true]);

it('keeps unique roster entries and refuses a rollback that would discard memberships', function () {
    $ctx = seedPartyWithShadow();
    $this->postJson('/api/v1/constant-parties', [
        'name' => 'Second', 'leader_character_id' => $ctx['leader']->id, 'game_id' => $ctx['game']->id,
    ])->assertCreated();
    $migration = require database_path('migrations/2026_12_09_122621_allow_characters_in_multiple_constant_parties.php');
    expect(fn () => $migration->down())->toThrow(RuntimeException::class, 'пока один персонаж состоит в нескольких КП')
        ->and($ctx['leader']->constantPartyMemberships()->count())->toBe(2);
    expect(fn () => $ctx['party']->members()->create(['character_id' => $ctx['leader']->id]))
        ->toThrow(UniqueConstraintViolationException::class);
});

it('notifies inviter when invitation is declined', function () {
    $ctx = seedConstantPartyContext();

    $partyId = actingAs($ctx['leaderUser'])
        ->postJson('/api/v1/constant-parties', [
            'game_id' => $ctx['game']->id,
            'name' => 'Static Squad',
            'leader_character_id' => $ctx['leader']->id,
        ])
        ->json('data.id');

    $invitationId = actingAs($ctx['leaderUser'])
        ->postJson("/api/v1/constant-parties/{$partyId}/invitations", [
            'character_id' => $ctx['member']->id,
        ])
        ->assertCreated()
        ->json('data.id');

    actingAs($ctx['memberUser'])
        ->postJson("/api/v1/constant-parties/invitations/{$invitationId}/decline")
        ->assertSuccessful()
        ->assertJsonPath('data.status', 'declined');

    expect(Notification::query()->where('user_id', $ctx['leaderUser']->id)->count())->toBe(1);
    expect(ConstantPartyMember::query()
        ->where('constant_party_id', $partyId)
        ->where('character_id', $ctx['member']->id)
        ->exists())->toBeFalse();
});

it('allows storage manager to add and grant item', function () {
    $ctx = seedConstantPartyContext();

    $partyId = actingAs($ctx['leaderUser'])
        ->postJson('/api/v1/constant-parties', [
            'game_id' => $ctx['game']->id,
            'name' => 'Static Squad',
            'leader_character_id' => $ctx['leader']->id,
        ])
        ->json('data.id');

    ConstantPartyMember::query()->create([
        'constant_party_id' => $partyId,
        'character_id' => $ctx['member']->id,
        'role' => ConstantPartyMember::ROLE_MEMBER,
        'can_manage_storage' => false,
        'joined_at' => now(),
    ]);

    $itemId = actingAs($ctx['leaderUser'])
        ->postJson("/api/v1/constant-parties/{$partyId}/storage/items", [
            'name' => 'Sword',
            'quantity' => 1,
            'actor_character_id' => $ctx['leader']->id,
        ])
        ->assertCreated()
        ->json('data.id');

    actingAs($ctx['leaderUser'])
        ->postJson("/api/v1/constant-parties/{$partyId}/storage/grants", [
            'item_id' => $itemId,
            'received_by_character_id' => $ctx['member']->id,
            'granted_by_character_id' => $ctx['leader']->id,
            'quantity' => 1,
            'reason' => 'Raid',
        ])
        ->assertCreated()
        ->assertJsonPath('data.reason', 'Raid');

    expect(ConstantPartyStorageItemGrant::query()
        ->where('constant_party_id', $partyId)
        ->where('item_id', $itemId)
        ->count())->toBe(1);
});

it('allows storage manager to edit item name and quantity', function () {
    $ctx = seedConstantPartyContext();

    $partyId = actingAs($ctx['leaderUser'])
        ->postJson('/api/v1/constant-parties', [
            'game_id' => $ctx['game']->id,
            'name' => 'Static Squad',
            'leader_character_id' => $ctx['leader']->id,
        ])
        ->json('data.id');

    $itemId = actingAs($ctx['leaderUser'])
        ->postJson("/api/v1/constant-parties/{$partyId}/storage/items", [
            'name' => 'Sword',
            'quantity' => 3,
            'actor_character_id' => $ctx['leader']->id,
        ])
        ->assertCreated()
        ->json('data.id');

    actingAs($ctx['leaderUser'])
        ->patchJson("/api/v1/constant-parties/{$partyId}/storage/items/{$itemId}", [
            'name' => 'Great Sword',
            'quantity' => 12,
            'actor_character_id' => $ctx['leader']->id,
        ])
        ->assertSuccessful()
        ->assertJsonPath('data.name', 'Great Sword')
        ->assertJsonPath('data.quantity', 12);

    actingAs($ctx['leaderUser'])
        ->patchJson("/api/v1/constant-parties/{$partyId}/storage/items/{$itemId}", [
            'name' => 'Great Sword',
            'quantity' => null,
            'actor_character_id' => $ctx['leader']->id,
        ])
        ->assertSuccessful()
        ->assertJsonPath('data.quantity', null);

    expect(ConstantPartyStorageItem::query()->findOrFail($itemId))
        ->name->toBe('Great Sword')
        ->quantity->toBeNull();
});

it('records and lists constant party storage logs', function () {
    $ctx = seedConstantPartyContext();

    $partyId = actingAs($ctx['leaderUser'])
        ->postJson('/api/v1/constant-parties', [
            'game_id' => $ctx['game']->id,
            'name' => 'Static Squad',
            'leader_character_id' => $ctx['leader']->id,
        ])
        ->json('data.id');

    ConstantPartyMember::query()->create([
        'constant_party_id' => $partyId,
        'character_id' => $ctx['member']->id,
        'role' => ConstantPartyMember::ROLE_MEMBER,
        'can_manage_storage' => false,
        'joined_at' => now(),
    ]);

    $itemId = actingAs($ctx['leaderUser'])
        ->postJson("/api/v1/constant-parties/{$partyId}/storage/items", [
            'name' => 'Sword',
            'quantity' => 3,
            'actor_character_id' => $ctx['leader']->id,
        ])
        ->assertCreated()
        ->json('data.id');

    actingAs($ctx['leaderUser'])
        ->patchJson("/api/v1/constant-parties/{$partyId}/storage/items/{$itemId}", [
            'name' => 'Great Sword',
            'quantity' => 7,
            'actor_character_id' => $ctx['leader']->id,
        ])
        ->assertSuccessful();

    $deletedItemId = actingAs($ctx['leaderUser'])
        ->postJson("/api/v1/constant-parties/{$partyId}/storage/items", [
            'name' => 'Temporary Item',
            'quantity' => 2,
            'actor_character_id' => $ctx['leader']->id,
        ])
        ->assertCreated()
        ->json('data.id');

    actingAs($ctx['leaderUser'])
        ->deleteJson("/api/v1/constant-parties/{$partyId}/storage/items/{$deletedItemId}")
        ->assertNoContent();

    actingAs($ctx['leaderUser'])
        ->postJson("/api/v1/constant-parties/{$partyId}/storage/grants", [
            'item_id' => $itemId,
            'received_by_character_id' => $ctx['member']->id,
            'granted_by_character_id' => $ctx['leader']->id,
            'quantity' => 2,
            'reason' => 'Raid reward',
        ])
        ->assertCreated()
        ->assertJsonPath('data.quantity', 2);

    actingAs($ctx['memberUser'])
        ->getJson("/api/v1/constant-parties/{$partyId}/storage/logs")
        ->assertSuccessful()
        ->assertJsonCount(7, 'data')
        ->assertJsonPath('data.0.action', ConstantPartyStorageLog::ACTION_ITEM_GRANTED)
        ->assertJsonPath('data.0.item_name', 'Great Sword')
        ->assertJsonPath('data.0.actor_character_name', 'Leader')
        ->assertJsonPath('data.0.recipient_character_name', 'Member')
        ->assertJsonPath('data.0.old_value.quantity', 7)
        ->assertJsonPath('data.0.new_value.quantity', 5)
        ->assertJsonPath('data.0.metadata.quantity', 2)
        ->assertJsonPath('data.1.action', ConstantPartyStorageLog::ACTION_ITEM_DELETED)
        ->assertJsonPath('data.1.item_id', null)
        ->assertJsonPath('data.1.item_name', 'Temporary Item')
        ->assertJsonPath('data.3.action', ConstantPartyStorageLog::ACTION_QUANTITY_CHANGED)
        ->assertJsonPath('data.3.old_value.quantity', 3)
        ->assertJsonPath('data.3.new_value.quantity', 7)
        ->assertJsonPath('data.4.action', ConstantPartyStorageLog::ACTION_ITEM_RENAMED)
        ->assertJsonPath('data.4.old_value.name', 'Sword')
        ->assertJsonPath('data.4.new_value.name', 'Great Sword');

    expect(ConstantPartyStorageLog::query()
        ->where('constant_party_id', $partyId)
        ->count())->toBe(7);
});

it('records joining, leaving, and removing constant party members', function () {
    $ctx = seedConstantPartyContext();

    $partyId = actingAs($ctx['leaderUser'])
        ->postJson('/api/v1/constant-parties', [
            'game_id' => $ctx['game']->id,
            'name' => 'Static Squad',
            'leader_character_id' => $ctx['leader']->id,
        ])
        ->assertCreated()
        ->json('data.id');

    $invitationId = actingAs($ctx['leaderUser'])
        ->postJson("/api/v1/constant-parties/{$partyId}/invitations", [
            'character_id' => $ctx['member']->id,
        ])
        ->assertCreated()
        ->json('data.id');

    actingAs($ctx['memberUser'])
        ->postJson("/api/v1/constant-parties/invitations/{$invitationId}/accept")
        ->assertSuccessful();

    $joinMessage = 'Персонаж Member вступил в КП «Static Squad». Инициатор: Leader.';
    expect(Notification::query()->where('message', $joinMessage)->count())->toBe(2)
        ->and(Notification::query()
            ->where('user_id', $ctx['leaderUser']->id)
            ->where('message', $joinMessage)
            ->exists())->toBeTrue()
        ->and(Notification::query()
            ->where('user_id', $ctx['memberUser']->id)
            ->where('message', $joinMessage)
            ->exists())->toBeTrue();

    Notification::query()->delete();

    $member = ConstantPartyMember::query()
        ->where('constant_party_id', $partyId)
        ->where('character_id', $ctx['member']->id)
        ->firstOrFail();

    actingAs($ctx['memberUser'])
        ->deleteJson("/api/v1/constant-parties/{$partyId}/members/{$member->id}")
        ->assertNoContent();

    $leaveMessage = 'Персонаж Member покинул КП «Static Squad». Инициатор: Member.';
    expect(Notification::query()->where('message', $leaveMessage)->count())->toBe(2)
        ->and(Notification::query()
            ->where('user_id', $ctx['memberUser']->id)
            ->where('message', $leaveMessage)
            ->where('link', '/my-constant-parties')
            ->exists())->toBeTrue();

    Notification::query()->delete();

    $member = ConstantPartyMember::query()->create([
        'constant_party_id' => $partyId,
        'character_id' => $ctx['member']->id,
        'role' => ConstantPartyMember::ROLE_MEMBER,
        'can_manage_storage' => false,
        'joined_at' => now(),
    ]);

    actingAs($ctx['leaderUser'])
        ->deleteJson("/api/v1/constant-parties/{$partyId}/members/{$member->id}")
        ->assertNoContent();

    $removeMessage = 'Персонаж Member исключён из КП «Static Squad». Инициатор: Leader.';
    expect(Notification::query()->where('message', $removeMessage)->count())->toBe(2)
        ->and(Notification::query()
            ->where('user_id', $ctx['memberUser']->id)
            ->where('message', $removeMessage)
            ->where('link', '/my-constant-parties')
            ->exists())->toBeTrue();

    $logs = ConstantPartyStorageLog::query()
        ->where('constant_party_id', $partyId)
        ->orderByDesc('id')
        ->get();

    expect($logs)->toHaveCount(4)
        ->and($logs[0]->action)->toBe(ConstantPartyStorageLog::ACTION_MEMBER_REMOVED)
        ->and($logs[0]->actor_character_name)->toBe('Leader')
        ->and($logs[0]->recipient_character_name)->toBe('Member')
        ->and($logs[1]->action)->toBe(ConstantPartyStorageLog::ACTION_MEMBER_LEFT)
        ->and($logs[1]->actor_character_name)->toBe('Member')
        ->and($logs[2]->action)->toBe(ConstantPartyStorageLog::ACTION_MEMBER_JOINED)
        ->and($logs[2]->recipient_character_name)->toBe('Member')
        ->and($logs[3]->action)->toBe(ConstantPartyStorageLog::ACTION_MEMBER_JOINED)
        ->and($logs[3]->recipient_character_name)->toBe('Leader');
});

it('filters, sorts, and paginates fifty constant party logs', function () {
    $ctx = seedConstantPartyContext();

    $partyId = actingAs($ctx['leaderUser'])
        ->postJson('/api/v1/constant-parties', [
            'game_id' => $ctx['game']->id,
            'name' => 'Static Squad',
            'leader_character_id' => $ctx['leader']->id,
        ])
        ->assertCreated()
        ->json('data.id');

    foreach (range(1, 55) as $index) {
        ConstantPartyStorageLog::query()->forceCreate([
            'constant_party_id' => $partyId,
            'actor_character_id' => $ctx['leader']->id,
            'action' => ConstantPartyStorageLog::ACTION_QUANTITY_CHANGED,
            'item_name' => "Item {$index}",
            'actor_character_name' => 'Leader',
            'old_value' => ['quantity' => $index - 1],
            'new_value' => ['quantity' => $index],
            'created_at' => now()->setDate(2030, 1, 1)->startOfDay()->addMinutes($index),
        ]);
    }

    actingAs($ctx['leaderUser'])
        ->getJson("/api/v1/constant-parties/{$partyId}/storage/logs")
        ->assertSuccessful()
        ->assertJsonCount(50, 'data')
        ->assertJsonPath('data.0.item_name', 'Item 55')
        ->assertJsonPath('meta.current_page', 1)
        ->assertJsonPath('meta.last_page', 2)
        ->assertJsonPath('meta.per_page', 50);

    actingAs($ctx['leaderUser'])
        ->getJson("/api/v1/constant-parties/{$partyId}/storage/logs?date_from=2030-01-01&date_to=2030-01-01&sort=asc&page=2")
        ->assertSuccessful()
        ->assertJsonCount(5, 'data')
        ->assertJsonPath('data.0.item_name', 'Item 51')
        ->assertJsonPath('meta.current_page', 2)
        ->assertJsonPath('meta.last_page', 2);
});

it('keeps item history available after member leaves constant party', function () {
    $ctx = seedConstantPartyContext();

    $partyId = actingAs($ctx['leaderUser'])
        ->postJson('/api/v1/constant-parties', [
            'game_id' => $ctx['game']->id,
            'name' => 'Static Squad',
            'leader_character_id' => $ctx['leader']->id,
        ])
        ->json('data.id');

    $member = ConstantPartyMember::query()->create([
        'constant_party_id' => $partyId,
        'character_id' => $ctx['member']->id,
        'role' => ConstantPartyMember::ROLE_MEMBER,
        'can_manage_storage' => false,
        'joined_at' => now()->subDay(),
    ]);

    $itemId = actingAs($ctx['leaderUser'])
        ->postJson("/api/v1/constant-parties/{$partyId}/storage/items", [
            'name' => 'Sword',
            'quantity' => 1,
            'actor_character_id' => $ctx['leader']->id,
        ])
        ->assertCreated()
        ->json('data.id');

    actingAs($ctx['leaderUser'])
        ->postJson("/api/v1/constant-parties/{$partyId}/storage/grants", [
            'item_id' => $itemId,
            'received_by_character_id' => $ctx['member']->id,
            'granted_by_character_id' => $ctx['leader']->id,
            'quantity' => 1,
            'reason' => 'Raid',
        ])
        ->assertCreated();

    actingAs($ctx['leaderUser'])
        ->deleteJson("/api/v1/constant-parties/{$partyId}/members/{$member->id}")
        ->assertNoContent();

    expect(ConstantPartyFormerMember::query()
        ->where('constant_party_id', $partyId)
        ->where('character_id', $ctx['member']->id)
        ->exists())->toBeTrue();

    actingAs($ctx['leaderUser'])
        ->getJson("/api/v1/constant-parties/{$partyId}/storage/former-members")
        ->assertSuccessful()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.character.name', 'Member');

    actingAs($ctx['leaderUser'])
        ->getJson("/api/v1/constant-parties/{$partyId}/storage/characters/{$ctx['member']->id}/grants")
        ->assertSuccessful()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.item.name', 'Sword')
        ->assertJsonPath('data.0.reason', 'Raid');

    actingAs($ctx['leaderUser'])
        ->getJson("/api/v1/constant-parties/{$partyId}/storage/characters/{$ctx['otherServerCharacter']->id}/grants")
        ->assertNotFound();
});

it('moves constant party to target server and preserves its storage when servers are merged', function () {
    $ctx = seedConstantPartyContext();

    $partyId = actingAs($ctx['leaderUser'])
        ->postJson('/api/v1/constant-parties', [
            'game_id' => $ctx['game']->id,
            'name' => 'Static Squad',
            'leader_character_id' => $ctx['leader']->id,
        ])
        ->json('data.id');

    $invitationId = actingAs($ctx['leaderUser'])
        ->postJson("/api/v1/constant-parties/{$partyId}/invitations", [
            'character_id' => $ctx['member']->id,
        ])
        ->assertCreated()
        ->json('data.id');

    $itemId = actingAs($ctx['leaderUser'])
        ->postJson("/api/v1/constant-parties/{$partyId}/storage/items", [
            'name' => 'Ancient Sword',
            'quantity' => 1,
            'actor_character_id' => $ctx['leader']->id,
        ])
        ->assertCreated()
        ->json('data.id');

    app(MergeServersAction::class)(
        $ctx['game'],
        $ctx['loc'],
        $ctx['otherServer']->id,
        [$ctx['server']->id],
    );

    expect($ctx['leader']->fresh()->server_id)->toBe($ctx['otherServer']->id)
        ->and(ConstantParty::query()->findOrFail($partyId)->server_id)->toBe($ctx['otherServer']->id)
        ->and(ConstantPartyMember::query()
            ->where('constant_party_id', $partyId)
            ->where('character_id', $ctx['leader']->id)
            ->exists())->toBeTrue()
        ->and(ConstantPartyStorageItem::query()
            ->where('id', $itemId)
            ->where('constant_party_id', $partyId)
            ->exists())->toBeTrue();

    actingAs($ctx['memberUser'])
        ->postJson("/api/v1/constant-parties/invitations/{$invitationId}/accept")
        ->assertSuccessful()
        ->assertJsonPath('data.status', 'accepted');

    actingAs($ctx['leaderUser'])
        ->getJson("/api/v1/constant-parties/{$partyId}/invitations/candidates?query=Other")
        ->assertSuccessful()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $ctx['otherServerCharacter']->id);
});
it('lists only parties and invitations of selected game', function () {
    $ctx = seedConstantPartyContext();

    $firstPartyId = actingAs($ctx['leaderUser'])
        ->postJson('/api/v1/constant-parties', [
            'game_id' => $ctx['game']->id,
            'name' => 'First Game Party',
            'leader_character_id' => $ctx['leader']->id,
        ])
        ->assertCreated()
        ->json('data.id');

    $secondGame = Game::query()->create([
        'name' => 'Second Game',
        'slug' => 'second-game',
        'is_active' => true,
    ]);
    $secondLoc = Localization::query()->create([
        'game_id' => $secondGame->id,
        'code' => 'eu',
        'name' => 'Europe',
        'is_active' => true,
    ]);
    $secondServer = Server::query()->create([
        'game_id' => $secondGame->id,
        'localization_id' => $secondLoc->id,
        'name' => 'Second Server',
        'slug' => 'second-server',
        'is_active' => true,
    ]);
    $secondLeader = Character::query()->create([
        'user_id' => $ctx['leaderUser']->id,
        'game_id' => $secondGame->id,
        'localization_id' => $secondLoc->id,
        'server_id' => $secondServer->id,
        'name' => 'Second Leader',
        'use_profile_avatar' => false,
        'is_main' => false,
    ]);
    $secondMember = Character::query()->create([
        'user_id' => $ctx['memberUser']->id,
        'game_id' => $secondGame->id,
        'localization_id' => $secondLoc->id,
        'server_id' => $secondServer->id,
        'name' => 'Second Member',
        'use_profile_avatar' => false,
        'is_main' => false,
    ]);

    $secondPartyId = actingAs($ctx['leaderUser'])
        ->postJson('/api/v1/constant-parties', [
            'game_id' => $secondGame->id,
            'name' => 'Second Game Party',
            'leader_character_id' => $secondLeader->id,
        ])
        ->assertCreated()
        ->json('data.id');

    $firstInvitationId = actingAs($ctx['leaderUser'])
        ->postJson("/api/v1/constant-parties/{$firstPartyId}/invitations", [
            'character_id' => $ctx['member']->id,
        ])
        ->assertCreated()
        ->json('data.id');

    actingAs($ctx['leaderUser'])
        ->postJson("/api/v1/constant-parties/{$secondPartyId}/invitations", [
            'character_id' => $secondMember->id,
        ])
        ->assertCreated();

    actingAs($ctx['leaderUser'])
        ->getJson("/api/v1/constant-parties?game_id={$ctx['game']->id}")
        ->assertSuccessful()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $firstPartyId);

    actingAs($ctx['memberUser'])
        ->getJson("/api/v1/constant-parties?game_id={$ctx['game']->id}")
        ->assertSuccessful()
        ->assertJsonCount(1, 'invitations')
        ->assertJsonPath('invitations.0.id', $firstInvitationId);

    actingAs($ctx['leaderUser'])
        ->withHeader('X-Site-Host', 'test-game.gg-hub.local')
        ->getJson("/api/v1/constant-parties?game_id={$secondGame->id}")
        ->assertNotFound();
    actingAs($ctx['leaderUser'])
        ->getJson("/api/v1/constant-parties/{$secondPartyId}?game_id={$ctx['game']->id}")
        ->assertNotFound();

    actingAs($ctx['leaderUser'])
        ->postJson('/api/v1/constant-parties', [
            'game_id' => $ctx['game']->id,
            'name' => 'Wrong Game Party',
            'leader_character_id' => $secondLeader->id,
        ])
        ->assertNotFound();
});

it('transfers constant party leadership atomically', function () {
    $ctx = seedConstantPartyContext();

    $partyId = actingAs($ctx['leaderUser'])
        ->postJson('/api/v1/constant-parties', [
            'game_id' => $ctx['game']->id,
            'name' => 'Static Squad',
            'leader_character_id' => $ctx['leader']->id,
        ])
        ->json('data.id');

    $oldLeaderMember = ConstantPartyMember::query()
        ->where('constant_party_id', $partyId)
        ->where('character_id', $ctx['leader']->id)
        ->firstOrFail();

    $newLeaderMember = ConstantPartyMember::query()->create([
        'constant_party_id' => $partyId,
        'character_id' => $ctx['member']->id,
        'role' => ConstantPartyMember::ROLE_MEMBER,
        'can_manage_storage' => false,
        'joined_at' => now(),
    ]);

    actingAs($ctx['leaderUser'])
        ->postJson("/api/v1/constant-parties/{$partyId}/members/{$newLeaderMember->id}/transfer-leadership")
        ->assertSuccessful()
        ->assertJsonPath('data.leader_character_id', $ctx['member']->id)
        ->assertJsonPath('data.my_member.role', ConstantPartyMember::ROLE_MEMBER)
        ->assertJsonPath('data.my_member.can_manage_storage', false);

    expect(ConstantParty::query()->findOrFail($partyId)->leader_character_id)
        ->toBe($ctx['member']->id)
        ->and($oldLeaderMember->fresh()->role)
        ->toBe(ConstantPartyMember::ROLE_MEMBER)
        ->and($oldLeaderMember->fresh()->can_manage_storage)
        ->toBeFalse()
        ->and($newLeaderMember->fresh()->role)
        ->toBe(ConstantPartyMember::ROLE_LEADER)
        ->and($newLeaderMember->fresh()->can_manage_storage)
        ->toBeTrue();

    expect(Notification::query()
        ->where('user_id', $ctx['memberUser']->id)
        ->where('link', "/constant-parties/{$partyId}")
        ->exists())->toBeTrue();

    actingAs($ctx['leaderUser'])
        ->postJson("/api/v1/constant-parties/{$partyId}/members/{$newLeaderMember->id}/transfer-leadership")
        ->assertForbidden();

    actingAs($ctx['memberUser'])
        ->patchJson("/api/v1/constant-parties/{$partyId}/members/{$oldLeaderMember->id}", [
            'can_manage_storage' => true,
        ])
        ->assertSuccessful()
        ->assertJsonPath('data.can_manage_storage', true);
});

it('allows only the leader to dissolve a party and permanently deletes all related data', function () {
    $ctx = seedConstantPartyContext();

    $partyId = actingAs($ctx['leaderUser'])
        ->postJson('/api/v1/constant-parties', [
            'game_id' => $ctx['game']->id,
            'name' => 'Static Squad',
            'leader_character_id' => $ctx['leader']->id,
        ])
        ->json('data.id');

    $member = ConstantPartyMember::query()->create([
        'constant_party_id' => $partyId,
        'character_id' => $ctx['member']->id,
        'role' => ConstantPartyMember::ROLE_MEMBER,
        'can_manage_storage' => false,
        'joined_at' => now(),
    ]);
    ConstantPartyInvitation::query()->create([
        'constant_party_id' => $partyId,
        'invited_character_id' => $ctx['otherServerCharacter']->id,
        'invited_by_character_id' => $ctx['leader']->id,
        'status' => ConstantPartyInvitation::STATUS_PENDING,
    ]);
    $chatMessage = ConstantPartyChatMessage::query()->create([
        'constant_party_id' => $partyId,
        'character_id' => $ctx['leader']->id,
        'body' => 'Party message',
    ]);
    ConstantPartyChatMessageReceipt::query()->create([
        'message_id' => $chatMessage->id,
        'character_id' => $ctx['member']->id,
    ]);
    ConstantPartyChatSocketToken::query()->create([
        'token_hash' => str_repeat('a', 64),
        'constant_party_id' => $partyId,
        'character_id' => $ctx['leader']->id,
        'user_id' => $ctx['leaderUser']->id,
        'expires_at' => now()->addMinute(),
    ]);
    $tier = ConstantPartyStorageItemTier::query()->create([
        'constant_party_id' => $partyId,
        'name' => 'Rare',
        'sort_order' => 1,
    ]);
    $item = ConstantPartyStorageItem::query()->create([
        'constant_party_id' => $partyId,
        'tier_id' => $tier->id,
        'name' => 'Crystal',
        'quantity' => 8,
        'created_by_character_id' => $ctx['leader']->id,
    ]);
    ConstantPartyStorageItemGrant::query()->create([
        'constant_party_id' => $partyId,
        'item_id' => $item->id,
        'received_by_character_id' => $ctx['member']->id,
        'granted_by_character_id' => $ctx['leader']->id,
        'quantity' => 2,
        'granted_at' => now(),
    ]);
    ConstantPartyFormerMember::query()->create([
        'constant_party_id' => $partyId,
        'character_id' => $ctx['otherServerCharacter']->id,
        'joined_at' => now()->subDay(),
        'left_at' => now(),
    ]);

    Notification::query()->delete();

    actingAs($ctx['memberUser'])
        ->deleteJson("/api/v1/constant-parties/{$partyId}")
        ->assertForbidden();

    expect(ConstantParty::query()->whereKey($partyId)->exists())->toBeTrue();

    actingAs($ctx['leaderUser'])
        ->deleteJson("/api/v1/constant-parties/{$partyId}")
        ->assertNoContent();

    expect(ConstantParty::withTrashed()->whereKey($partyId)->exists())->toBeFalse();

    foreach ([
        'constant_party_members',
        'constant_party_invitations',
        'constant_party_chat_messages',
        'constant_party_chat_socket_tokens',
        'constant_party_storage_item_tiers',
        'constant_party_storage_items',
        'constant_party_storage_item_grants',
        'constant_party_former_members',
        'constant_party_storage_logs',
    ] as $table) {
        expect(DB::table($table)->where('constant_party_id', $partyId)->exists())->toBeFalse();
    }
    expect(DB::table('constant_party_chat_message_receipts')
        ->where('message_id', $chatMessage->id)
        ->exists())->toBeFalse();

    $notifications = Notification::query()
        ->whereIn('user_id', [$ctx['leaderUser']->id, $ctx['memberUser']->id])
        ->get();

    expect($notifications)->toHaveCount(2)
        ->and($notifications->pluck('user_id')->sort()->values()->all())
        ->toBe(collect([$ctx['leaderUser']->id, $ctx['memberUser']->id])->sort()->values()->all())
        ->and($notifications->every(fn (Notification $notification): bool => str_contains($notification->message, 'КП «Static Squad» распущена')
            && str_contains($notification->message, 'Инициатор: Leader')
            && $notification->link === '/my-constant-parties'
        ))->toBeTrue();
});

it('does not expose constant party chat endpoints while the feature is disabled', function () {
    config()->set('features.constant_party_chat', false);
    $ctx = seedConstantPartyContext();

    $partyId = actingAs($ctx['leaderUser'])
        ->postJson('/api/v1/constant-parties', [
            'game_id' => $ctx['game']->id,
            'name' => 'Silent Squad',
            'leader_character_id' => $ctx['leader']->id,
        ])
        ->assertCreated()
        ->json('data.id');

    actingAs($ctx['leaderUser'])
        ->getJson("/api/v1/constant-parties/{$partyId}/chat/messages")
        ->assertNotFound();

    Http::fake();
    app(ConstantPartyChatSocketBroadcaster::class)
        ->broadcastDeleted((int) $partyId, 1);
    Http::assertNothingSent();
});
it('tracks constant party chat delivery and read receipts with scoped socket tokens', function () {
    config()->set('features.constant_party_chat', true);
    putenv('SOCKET_SERVER_INTERNAL_TOKEN=test-internal-token');
    Http::fake();
    $ctx = seedConstantPartyContext();

    $partyId = actingAs($ctx['leaderUser'])
        ->postJson('/api/v1/constant-parties', [
            'game_id' => $ctx['game']->id,
            'name' => 'Static Squad',
            'leader_character_id' => $ctx['leader']->id,
        ])
        ->assertCreated()
        ->json('data.id');

    ConstantPartyMember::query()->create([
        'constant_party_id' => $partyId,
        'character_id' => $ctx['member']->id,
        'role' => ConstantPartyMember::ROLE_MEMBER,
        'can_manage_storage' => false,
        'joined_at' => now(),
    ]);

    $messageId = actingAs($ctx['leaderUser'])
        ->postJson("/api/v1/constant-parties/{$partyId}/chat/messages", [
            'character_id' => $ctx['leader']->id,
            'body' => 'Ready for raid?',
        ])
        ->assertSuccessful()
        ->assertJsonPath('data.recipient_count', 1)
        ->assertJsonPath('data.delivered_count', 0)
        ->assertJsonPath('data.read_count', 0)
        ->assertJsonPath('data.delivery_status', 'sent')
        ->json('data.id');

    Http::assertSent(fn ($request): bool => str_ends_with($request->url(), '/constant-party-chat/broadcast-created')
        && $request->hasHeader('X-Socket-Internal-Token')
    );

    expect(ConstantPartyChatMessageReceipt::query()
        ->where('message_id', $messageId)
        ->where('character_id', $ctx['member']->id)
        ->whereNull('delivered_at')
        ->whereNull('read_at')
        ->exists())->toBeTrue();

    actingAs($ctx['memberUser'])
        ->postJson("/api/v1/constant-parties/{$partyId}/chat/receipts/delivered", [
            'character_id' => $ctx['member']->id,
            'message_ids' => [$messageId],
        ])
        ->assertSuccessful()
        ->assertJsonPath('data.0.delivery_status', 'delivered')
        ->assertJsonPath('data.0.delivered_count', 1)
        ->assertJsonPath('data.0.read_count', 0);

    actingAs($ctx['memberUser'])
        ->postJson("/api/v1/constant-parties/{$partyId}/chat/receipts/read", [
            'character_id' => $ctx['member']->id,
            'message_ids' => [$messageId],
        ])
        ->assertSuccessful()
        ->assertJsonPath('data.0.delivery_status', 'read')
        ->assertJsonPath('data.0.read_count', 1);

    $plainToken = actingAs($ctx['memberUser'])
        ->postJson("/api/v1/constant-parties/{$partyId}/chat/socket-token", [
            'character_id' => $ctx['member']->id,
        ])
        ->assertSuccessful()
        ->json('data.token');

    $this->postJson('/api/v1/constant-party-chat/socket-auth', [
        'token' => $plainToken,
    ])
        ->assertSuccessful()
        ->assertJsonPath('data.party_id', $partyId)
        ->assertJsonPath('data.character.id', $ctx['member']->id)
        ->assertJsonPath('data.character.name', 'Member');

    actingAs($ctx['memberUser'])
        ->postJson("/api/v1/constant-parties/{$partyId}/chat/socket-token", [
            'character_id' => $ctx['otherServerCharacter']->id,
        ])
        ->assertForbidden();

    $this->postJson('/api/v1/constant-party-chat/socket-auth', [
        'token' => 'invalid-token-that-cannot-authorize-a-private-chat-room',
    ])->assertUnauthorized();
});

function seedPartyWithShadow(string $name = 'Fox'): array
{
    Http::fake();
    $ctx = seedConstantPartyContext();
    $partyId = actingAs($ctx['leaderUser'])->postJson('/api/v1/constant-parties', [
        'game_id' => $ctx['game']->id,
        'leader_character_id' => $ctx['leader']->id,
        'name' => 'Shadow Squad',
    ])->assertCreated()->json('data.id');
    $party = ConstantParty::findOrFail($partyId);
    $url = "/api/v1/constant-parties/{$partyId}";
    $member = actingAs($ctx['leaderUser'])->postJson($url.'/shadow-members', ['name' => $name])
        ->assertCreated()->assertJsonPath('data.character.user_id', null)->json('data');
    $shadow = Character::findOrFail($member['character_id']);

    return [...$ctx, 'party' => $party, 'url' => $url, 'shadow' => $shadow,
        'shadowMember' => ConstantPartyMember::findOrFail($member['id']),
        'claimUrl' => "/api/v1/party-claims/{$shadow->id}", 'linkUrl' => "{$url}/shadow-members/{$shadow->id}/link"];
}

it('limits shadow management to the leader and searches eligible owned characters on the party server', function () {
    $ctx = seedPartyWithShadow();
    $manager = $ctx['party']->members()->create(['character_id' => $ctx['member']->id, 'can_manage_storage' => true]);
    $base = $ctx['url'].'/shadow-members';
    actingAs($ctx['memberUser'])->postJson($base, ['name' => 'Another'])->assertForbidden();
    actingAs($ctx['memberUser'])->postJson($ctx['linkUrl'])->assertForbidden();
    actingAs($ctx['memberUser'])->deleteJson($ctx['linkUrl'])->assertForbidden();
    actingAs($ctx['memberUser'])->getJson($base.'/candidates?query=Mem')->assertForbidden();
    actingAs($ctx['leaderUser'])->getJson($base.'/candidates?query=Mem')->assertOk()
        ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $ctx['member']->id);
    actingAs($ctx['leaderUser'])->getJson($base.'/candidates?query=Fox')->assertOk()->assertJsonCount(0, 'data');
    actingAs($ctx['leaderUser'])->getJson($base.'/candidates?query=Other')->assertOk()->assertJsonCount(0, 'data');
    actingAs($ctx['leaderUser'])->postJson($base, ['name' => '  '])->assertJsonValidationErrors('name');
    actingAs($ctx['leaderUser'])->postJson($base, ['name' => ' fox '])->assertUnprocessable();
    actingAs($ctx['leaderUser'])->postJson($base, ['name' => 'Another', 'game_class_ids' => [9999]])
        ->assertUnprocessable();
    actingAs($ctx['leaderUser'])->postJson($ctx['linkUrl'], ['character_id' => $ctx['otherServerCharacter']->id])->assertNotFound();
    actingAs($ctx['leaderUser'])->postJson($ctx['linkUrl'], ['character_id' => $ctx['member']->id])->assertConflict();
    $memberUrl = $ctx['url'].'/members/'.$ctx['shadowMember']->id;
    actingAs($ctx['leaderUser'])->postJson($memberUrl.'/transfer-leadership')->assertUnprocessable();
    actingAs($ctx['leaderUser'])->patchJson($memberUrl, ['can_manage_storage' => true])->assertUnprocessable();
    config(['features.constant_party_chat' => true]);
    actingAs($ctx['leaderUser'])->postJson($ctx['url'].'/chat/messages', ['character_id' => $ctx['leader']->id, 'body' => 'Ready'])
        ->assertSuccessful()->assertJsonPath('data.recipient_count', 1);
    actingAs($ctx['leaderUser'])->postJson($ctx['url'].'/chat/messages', ['character_id' => $ctx['shadow']->id, 'body' => 'Ready'])
        ->assertForbidden();
    actingAs($ctx['leaderUser'])->deleteJson($ctx['url'].'/members/'.$manager->id)->assertNoContent();
    actingAs($ctx['leaderUser'])->deleteJson($ctx['url'])->assertNoContent();
    $this->assertDatabaseMissing('characters', ['id' => $ctx['shadow']->id]);
});

it('preserves a dissolved party shadow while a guild report still references it', function () {
    $ctx = seedPartyWithShadow();
    $world = $ctx['leader']->only(['game_id', 'localization_id', 'server_id']);
    $guild = Guild::create($world + ['owner_id' => $ctx['leaderUser']->id, 'name' => 'North', 'slug' => 'north']);
    $report = DB::table('event_histories')->insertGetId(['guild_id' => $guild->id, 'created_at' => now()]);
    DB::table('event_history_participants')->insert(['event_history_id' => $report, 'character_id' => $ctx['shadow']->id]);
    $former = Character::create($world + ['name' => 'Former', 'shadow_guild_id' => $guild->id, 'shadow_archived_at' => now()]);
    DB::table('constant_party_former_members')->insert([
        'constant_party_id' => $ctx['party']->id, 'character_id' => $former->id, 'left_at' => now(),
    ]);

    actingAs($ctx['leaderUser'])->deleteJson($ctx['url'])->assertNoContent();
    expect($ctx['shadow']->fresh()->shadow_archived_at)->not->toBeNull();
    $this->assertDatabaseHas('event_history_participants', ['event_history_id' => $report, 'character_id' => $ctx['shadow']->id]);
    $this->assertDatabaseMissing('characters', ['id' => $former->id]);
});

it('keeps grants, historical names, stock and membership dates through a personal claim, retry and departure', function (bool $alreadyMember) {
    $ctx = seedPartyWithShadow();
    $party = $ctx['party'];
    $joined = now()->subDays(20)->startOfSecond();
    $ctx['shadowMember']->update(['joined_at' => $joined]);
    $real = $ctx['member'];
    $other = actingAs($ctx['memberUser'])->postJson('/api/v1/constant-parties', [
        'game_id' => $ctx['game']->id, 'leader_character_id' => $real->id, 'name' => 'Other',
    ])->assertCreated()->json('data.id');
    $sharedParty = actingAs($ctx['leaderUser'])->postJson('/api/v1/constant-parties', [
        'game_id' => $ctx['game']->id, 'leader_character_id' => $ctx['leader']->id, 'name' => 'Reserve',
    ])->assertCreated()->json('data.id');
    $sharedMember = ConstantParty::findOrFail($sharedParty)->members()->create([
        'character_id' => $ctx['shadow']->id, 'joined_at' => now(),
    ])->id;
    $existing = $alreadyMember ? $party->members()->create([
        'character_id' => $real->id, 'role' => 'member', 'joined_at' => $joined->copy()->subMonth(), 'can_manage_storage' => true,
    ]) : null;
    $item = ConstantPartyStorageItem::create([
        'constant_party_id' => $party->id, 'name' => 'Bow', 'quantity' => 10, 'created_by_character_id' => $ctx['leader']->id,
    ]);
    $grant = [
        'item_id' => $item->id, 'granted_by_character_id' => $ctx['leader']->id, 'quantity' => 2, 'reason' => 'Raid',
    ];
    $grantIds = [];
    foreach (array_filter([$ctx['shadow']->id, $existing?->character_id]) as $recipient) {
        $grantIds[] = actingAs($ctx['leaderUser'])->postJson($ctx['url'].'/storage/grants', $grant + ['received_by_character_id' => $recipient])
            ->assertCreated()->json('data.id');
    }

    actingAs($ctx['leaderUser'])->postJson($ctx['linkUrl'], ['character_id' => $real->id, 'merge_member_id' => $existing?->id])
        ->assertCreated()->assertJsonPath('path', null);
    $token = parse_url(Notification::where('user_id', $ctx['memberUser']->id)->latest('id')->value('link'), PHP_URL_FRAGMENT);
    $input = ['token' => $token];
    actingAs($ctx['leaderUser'])->postJson($ctx['claimUrl'].'/preview', $input)->assertForbidden();
    $version = actingAs($ctx['memberUser'])->postJson($ctx['claimUrl'].'/preview', $input)
        ->assertOk()->assertJsonPath('target_name', $real->name)->assertJsonPath('in_party', $alreadyMember)
        ->assertJsonCount(2, 'parties')->assertJsonPath('parties.1.id', $sharedParty)->json('version');
    actingAs($ctx['memberUser'])->postJson($ctx['claimUrl'].'/confirm', $input)->assertJsonValidationErrors('version');
    actingAs($ctx['memberUser'])->postJson($ctx['claimUrl'].'/confirm', $input + ['version' => str_repeat('0', 64)])->assertConflict();
    for ($i = 0; $i < 2; $i++) {
        actingAs($ctx['memberUser'])->postJson($ctx['claimUrl'].'/confirm', $input + ['version' => $version])
            ->assertOk()->assertJsonPath('completed', true);
    }
    $member = $real->constantPartyMemberships()->where('constant_party_id', $party->id)->sole();
    expect($member->id)->toBe($existing?->id ?? $ctx['shadowMember']->id)
        ->and($member->joined_at->equalTo($joined))->toBeTrue()
        ->and($member->can_manage_storage)->toBe($alreadyMember)
        ->and($party->members()->count())->toBe(2)
        ->and($party->formerMembers()->count())->toBe(0)
        ->and($ctx['shadow']->fresh())->toBeNull()
        ->and($item->fresh()->quantity)->toBe(10 - 2 * count($grantIds))
        ->and(ConstantPartyStorageLog::where('action', 'shadow_claimed')->count())->toBe(2)
        ->and(ConstantPartyStorageLog::where('action', 'item_granted')->where('recipient_character_name', 'Fox')->count())->toBe(1);
    $grantIds[] = actingAs($ctx['leaderUser'])->postJson($ctx['url'].'/storage/grants', $grant + [
        'received_by_character_id' => $ctx['shadow']->id,
    ])->assertCreated()->json('data.id');
    foreach ($grantIds as $id) {
        $this->assertDatabaseHas('constant_party_storage_item_grants', ['id' => $id, 'received_by_character_id' => $real->id]);
    }
    $historyUrl = $ctx['url'].'/storage/characters/'.$real->id.'/grants';
    $checkHistory = function () use ($ctx, $historyUrl, $grantIds) {
        $rows = actingAs($ctx['leaderUser'])->getJson($historyUrl)->assertOk()->json('data');
        expect(collect($rows)->pluck('id')->sort()->values()->all())->toBe($grantIds)
            ->and(collect($rows)->pluck('reason')->unique()->all())->toBe(['Raid']);
    };
    $checkHistory();
    $otherItem = ConstantPartyStorageItem::create([
        'constant_party_id' => $other, 'name' => 'Sword', 'quantity' => 3, 'created_by_character_id' => $real->id,
    ]);
    actingAs($ctx['memberUser'])->postJson("/api/v1/constant-parties/{$other}/storage/grants", [
        'item_id' => $otherItem->id, 'quantity' => 1, 'granted_by_character_id' => $real->id,
        'received_by_character_id' => $ctx['shadow']->id,
    ])->assertUnprocessable()->assertJsonValidationErrors('received_by_character_id');
    actingAs($ctx['memberUser'])->deleteJson($ctx['url'].'/members/'.$member->id)->assertNoContent();
    $this->assertDatabaseHas('constant_party_members', ['constant_party_id' => $other, 'character_id' => $real->id, 'role' => 'leader']);
    $this->assertDatabaseHas('constant_party_members', ['id' => $sharedMember, 'constant_party_id' => $sharedParty, 'character_id' => $real->id]);
    actingAs($ctx['leaderUser'])->getJson($ctx['url'].'/storage/former-members')->assertOk()
        ->assertJsonCount(1, 'data')->assertJsonPath('data.0.character_id', $real->id);
    $checkHistory();
})->with([false, true]);

it('replaces the shadow with a new or previously registered player character', function (bool $registerFirst) {
    $ctx = seedPartyWithShadow();
    $player = User::factory()->create();
    $token = parse_url(actingAs($ctx['leaderUser'])->postJson($ctx['linkUrl'])->assertCreated()->json('path'), PHP_URL_FRAGMENT);
    $preview = fn () => actingAs($player)->postJson($ctx['claimUrl'].'/preview', ['token' => $token])->assertOk();
    $old = $preview()->assertJsonPath('target_name', null)->json('version');
    $real = $registerFirst ? Character::create($ctx['shadow']->only(['game_id', 'localization_id', 'server_id']) + [
        'user_id' => $player->id, 'name' => 'FOX',
    ]) : null;
    if ($registerFirst) {
        actingAs($player)->postJson($ctx['claimUrl'].'/confirm', ['token' => $token, 'version' => $old])->assertConflict();
    }
    $version = $preview()->json('version');
    actingAs($player)->postJson($ctx['claimUrl'].'/confirm', ['token' => $token, 'version' => $version])->assertOk();
    $real ??= $player->characters()->sole();
    expect($ctx['shadow']->fresh())->toBeNull()
        ->and($ctx['shadowMember']->fresh()->character_id)->toBe($real->id)
        ->and($real->fresh()->user_id)->toBe($player->id)
        ->and($real->fresh()->shadow_party_id)->toBeNull()
        ->and($player->characters()->count())->toBe(1);
})->with([false, true]);

it('invalidates replaced, revoked and expired party links and rejects other parties', function () {
    $ctx = seedPartyWithShadow();
    $issue = fn () => ['token' => parse_url(actingAs($ctx['leaderUser'])->postJson($ctx['linkUrl'])->assertCreated()->json('path'), PHP_URL_FRAGMENT)];
    $first = $issue();
    $second = $issue();
    actingAs($ctx['memberUser'])->postJson($ctx['claimUrl'].'/preview', $first)->assertGone();
    actingAs($ctx['leaderUser'])->deleteJson($ctx['linkUrl'])->assertNoContent();
    actingAs($ctx['memberUser'])->postJson($ctx['claimUrl'].'/preview', $second)->assertGone();
    $third = $issue();
    $this->travel(25)->hours();
    actingAs($ctx['memberUser'])->postJson($ctx['claimUrl'].'/preview', $third)->assertGone();
    $other = actingAs($ctx['memberUser'])->postJson('/api/v1/constant-parties', [
        'game_id' => $ctx['game']->id, 'leader_character_id' => $ctx['member']->id, 'name' => 'Other',
    ])->assertCreated()->json('data.id');
    actingAs($ctx['leaderUser'])->postJson($ctx['linkUrl'], ['character_id' => $ctx['member']->id])->assertCreated();
    actingAs($ctx['memberUser'])->postJson("/api/v1/constant-parties/{$other}/shadow-members/{$ctx['shadow']->id}/link")
        ->assertNotFound();
});

it('preserves selected classes and revokes an outstanding claim when the leader removes a shadow', function () {
    $ctx = seedPartyWithShadow();
    $class = $ctx['game']->gameClasses()->create(['name' => 'Mage', 'slug' => 'mage']);
    $member = actingAs($ctx['leaderUser'])->postJson($ctx['url'].'/shadow-members', [
        'name' => 'Mage', 'game_class_ids' => [$class->id],
    ])->assertCreated()->assertJsonPath('data.character.game_classes.0.id', $class->id)->json('data');
    $link = $this->postJson($ctx['url'].'/shadow-members/'.$member['character_id'].'/link')->assertCreated()->json('path');
    $this->deleteJson($ctx['url'].'/members/'.$member['id'])->assertNoContent();
    actingAs($ctx['memberUser'])->postJson('/api/v1/party-claims/'.$member['character_id'].'/preview', [
        'token' => parse_url($link, PHP_URL_FRAGMENT),
    ])->assertGone();
    expect(Character::findOrFail($member['character_id'])->shadow_archived_at)->not->toBeNull();
    $this->actingAs($ctx['leaderUser'])->postJson($ctx['url'].'/shadow-members/guild-candidates/'.$member['character_id'])
        ->assertNotFound();
    $replacement = $this->postJson($ctx['url'].'/shadow-members', ['name' => 'Mage'])->assertCreated()->json('data.character_id');
    expect($replacement)->not->toBe($member['character_id']);
    $this->artisan('community:prune-history')->assertSuccessful();
    $this->assertDatabaseHas('constant_party_former_members', ['character_id' => $member['character_id']]);
    $this->assertDatabaseHas('characters', ['id' => $member['character_id']]);
});

it('creates independent identically named cards in a guild and two parties', function () {
    $ctx = seedPartyWithShadow();
    $world = $ctx['leader']->only(['server_id', 'localization_id', 'game_id']);
    $guild = Guild::create($world + ['name' => 'North', 'slug' => 'north', 'owner_id' => $ctx['leaderUser']->id,
        'leader_character_id' => $ctx['leader']->id]);
    $guild->members()->create(['character_id' => $ctx['leader']->id]);
    $input = ['name' => $ctx['shadow']->name];
    $guildCard = actingAs($ctx['leaderUser'])->postJson("/api/v1/guilds/{$guild->id}/shadow-members", $input)
        ->assertCreated()->json('data.character_id');
    $secondParty = $this->postJson('/api/v1/constant-parties', [
        'game_id' => $ctx['game']->id, 'leader_character_id' => $ctx['leader']->id, 'name' => 'Reserve',
    ])->assertCreated()->json('data.id');
    $url = "/api/v1/constant-parties/{$secondParty}/shadow-members";
    $secondCard = $this->postJson($url, $input)->assertCreated()->json('data.character_id');
    expect(array_unique([$guildCard, $ctx['shadow']->id, $secondCard]))->toHaveCount(3);
    $this->postJson($url, $input)->assertUnprocessable();
    $this->postJson($url.'/'.$guildCard.'/link')->assertNotFound();
    $this->postJson($url.'/'.$secondCard.'/link')->assertCreated();
    actingAs($ctx['memberUser'])->postJson($url, ['name' => 'Other'])->assertForbidden();
    $token = parse_url(actingAs($ctx['leaderUser'])->postJson($ctx['linkUrl'])->assertCreated()->json('path'), PHP_URL_FRAGMENT);
    $input = ['token' => $token];
    $version = actingAs($ctx['memberUser'])->postJson($ctx['claimUrl'].'/preview', $input)->assertOk()->json('version');
    $this->postJson($ctx['claimUrl'].'/confirm', $input + ['version' => $version])->assertOk();
    $this->assertDatabaseMissing('characters', ['id' => $ctx['shadow']->id]);
    $this->assertDatabaseHas('characters', ['id' => $guildCard, 'user_id' => null]);
    $this->assertDatabaseHas('characters', ['id' => $secondCard, 'user_id' => null]);
    $this->assertDatabaseHas('guild_members', ['guild_id' => $guild->id, 'character_id' => $guildCard]);
    $this->assertDatabaseHas('constant_party_members', ['constant_party_id' => $secondParty, 'character_id' => $secondCard]);
});
