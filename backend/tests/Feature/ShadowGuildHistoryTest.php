<?php

use Domains\Access\Enums\PermissionScope;
use Domains\Access\Models\GuildRole;
use Domains\Access\Models\Permission;
use Domains\Access\Models\PermissionGroup;
use Domains\Character\Models\Character;
use Domains\ConstantParty\Models\ConstantParty;
use Domains\Event\Actions\CreateEventHistoryAction;
use Domains\Event\Actions\UpdateEventHistoryAction;
use Domains\Event\Models\Event;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Guild\Actions\MergeShadowGuildCharacterAction;
use Domains\Guild\Models\Guild;
use Domains\Guild\Models\GuildMember;
use Domains\GuildBank\Actions\CreateGuildBankItemGrantAction;
use Domains\GuildBank\Actions\RevokeGuildBankItemGrantAction;
use Domains\GuildBank\Models\GuildBankItem;
use Domains\GuildDkp\Actions\AdjustGuildUserDkpAction;
use Domains\GuildDkp\Actions\GetGuildUserDkpBalanceAction;
use Domains\GuildDkp\Actions\TransferShadowDkpAction;
use Domains\GuildDkp\Models\GuildDkpLedgerEntry;
use Domains\Notification\Models\Notification;
use Domains\Raid\Models\Raid;
use Domains\Tag\Models\Tag;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Validation\ValidationException;

uses(RefreshDatabase::class);

beforeEach(function () {
    $group = PermissionGroup::create(['scope' => PermissionScope::Guild, 'name' => 'Банк', 'slug' => 'bank']);
    Permission::create([
        'scope' => PermissionScope::Guild,
        'name' => 'Выдавать предметы',
        'slug' => 'peredavat-predmety-polzovateliam',
        'permission_group_id' => $group->id,
    ]);
    Permission::create([
        'scope' => PermissionScope::Guild,
        'name' => 'Формировать рейды',
        'slug' => 'formirovat-reidy',
        'permission_group_id' => $group->id,
    ]);
    Permission::create([
        'scope' => PermissionScope::Guild,
        'name' => 'Добавлять события календаря',
        'slug' => 'dobavliat-sobytie-kalendar',
        'permission_group_id' => $group->id,
    ]);
    $this->officer = User::factory()->create();
    $this->player = User::factory()->create();
    $game = Game::create(['name' => 'Игра', 'slug' => 'game', 'is_active' => true]);
    $loc = Localization::create(['game_id' => $game->id, 'code' => 'ru', 'name' => 'Русский']);
    $server = Server::create(['game_id' => $game->id, 'localization_id' => $loc->id, 'name' => 'Сервер', 'slug' => 'server']);
    $scope = ['game_id' => $game->id, 'localization_id' => $loc->id, 'server_id' => $server->id];
    $this->guild = Guild::create($scope + ['name' => 'Гильдия', 'slug' => 'guild', 'owner_id' => $this->officer->id, 'dkp_enabled' => true]);
    $this->leader = Character::create($scope + ['name' => 'Офицер', 'user_id' => $this->officer->id]);
    $this->shadow = Character::create($scope + ['name' => 'Лиса', 'shadow_guild_id' => $this->guild->id]);
    $this->target = Character::create($scope + ['name' => 'Лиса', 'user_id' => $this->player->id]);
    $this->guild->update(['leader_character_id' => $this->leader->id]);
    $this->joined = now()->subMonth()->startOfSecond();
    foreach ([$this->leader, $this->shadow, $this->target] as $character) {
        GuildMember::create(['guild_id' => $this->guild->id, 'character_id' => $character->id,
            'joined_at' => $character->is($this->shadow) ? $this->joined : now()]);
    }
    $this->balance = app(GetGuildUserDkpBalanceAction::class);
    $this->merge = app(MergeShadowGuildCharacterAction::class);
});

it('carries attendance, bank grants, roster dates and the net shadow balance into the existing profile', function () {
    $event = app(CreateEventHistoryAction::class)([
        'guild_id' => $this->guild->id, 'title' => 'Рейд', 'dkp_base_points' => 80,
        'participants' => [['character_id' => $this->shadow->id]],
    ]);
    $item = GuildBankItem::create(['guild_id' => $this->guild->id, 'name' => 'Кольцо', 'dkp_cost' => 20, 'quantity' => 1]);
    $grant = app(CreateGuildBankItemGrantAction::class)($this->guild, [
        'guild_bank_item_id' => $item->id,
        'received_by_character_id' => $this->shadow->id,
        'reason' => 'Награда рейда',
    ], $this->officer);
    $adjust = app(AdjustGuildUserDkpAction::class);
    $adjust($this->guild, $this->player->id, $this->officer, ['amount' => 40, 'character_id' => $this->target->id]);

    $this->actingAs($this->officer)->getJson("/api/v1/guilds/{$this->guild->id}/members/{$this->shadow->id}/dkp")
        ->assertOk()->assertJsonPath('data.balance', 60)->assertJsonPath('data.user_id', null);
    $this->getJson("/api/v1/guilds/{$this->guild->id}/dkp/ledger?user_name=Лиса&source=bank_grant")
        ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.character.id', $this->shadow->id);

    $path = $this->postJson("/api/v1/guilds/{$this->guild->id}/shadow-members/{$this->shadow->id}/claim-link")
        ->assertCreated()->json('path');
    $claimUrl = '/api/v1/shadow-claims/'.$this->shadow->id;
    $token = parse_url($path, PHP_URL_FRAGMENT);
    $version = $this->actingAs($this->player)->postJson($claimUrl.'/preview', ['token' => $token])
        ->assertOk()->json('version');
    $this->postJson($claimUrl.'/confirm', [
        'token' => $token, 'version' => $version, 'operation_id' => str_repeat('c', 32), 'confirmed' => true,
    ])->assertOk()->assertJsonPath('character_id', $this->target->id);
    $this->assertDatabaseMissing('characters', ['id' => $this->shadow->id]);
    $this->assertDatabaseMissing('guild_dkp_ledger_entries', ['character_id' => $this->shadow->id]);
    expect($event->participants()->sole()->character_id)->toBe($this->target->id)
        ->and($grant->fresh()->received_by_character_id)->toBe($this->target->id)
        ->and($grant->fresh()->granted_by_character_id)->toBe($this->leader->id)
        ->and($grant->fresh()->reason)->toBe('Награда рейда')
        ->and($this->target->guildMember()->sole()->joined_at->equalTo($this->joined))->toBeTrue()
        ->and($this->shadow->guildMember()->exists())->toBeFalse()
        ->and(($this->balance)($this->guild, $this->player->id))->toBe(100);
    app(TransferShadowDkpAction::class)($this->guild, $this->shadow, $this->player->id);
    expect(($this->balance)($this->guild, $this->player->id))->toBe(100);

    app(RevokeGuildBankItemGrantAction::class)($this->guild, $grant->fresh(), $this->officer);
    expect(($this->balance)($this->guild, $this->player->id))->toBe(120)
        ->and($item->fresh()->quantity)->toBe(1);

    $update = app(UpdateEventHistoryAction::class);
    $update($event->fresh(), ['dkp_base_points' => 50]);
    $update($event->fresh(), ['dkp_base_points' => 50]);
    expect(($this->balance)($this->guild, $this->player->id))->toBe(90)
        ->and(GuildDkpLedgerEntry::where('source', 'historical_event_correction')->count())->toBe(1);
});

it('claims independent guild and party cards on one character in either order', function (bool $guildFirst, bool $personal) {
    $this->target->guildMember()->delete();
    if ($personal) {
        $this->shadow->update(['name' => 'Прежний ник']);
    }
    $guildUrl = "/api/v1/guilds/{$this->guild->id}";
    $partyId = $this->actingAs($this->officer)->postJson('/api/v1/constant-parties', [
        'name' => 'Рейд', 'game_id' => $this->guild->game_id, 'leader_character_id' => $this->leader->id,
    ])->assertCreated()->json('data.id');
    $partyUrl = "/api/v1/constant-parties/{$partyId}";
    $partyShadowId = $this->postJson($partyUrl.'/shadow-members', ['name' => $this->target->name])
        ->assertCreated()->json('data.character_id');
    expect($partyShadowId)->not->toBe($this->shadow->id);
    $partyJoined = now()->subDays(5)->startOfSecond();
    ConstantParty::findOrFail($partyId)->members()->where('character_id', $partyShadowId)->update(['joined_at' => $partyJoined]);

    $event = app(CreateEventHistoryAction::class)([
        'guild_id' => $this->guild->id, 'title' => 'Осада', 'dkp_base_points' => 80,
        'participants' => [['character_id' => $this->shadow->id]],
    ]);
    $item = GuildBankItem::create(['guild_id' => $this->guild->id, 'name' => 'Кольцо', 'quantity' => 1]);
    $guildGrant = app(CreateGuildBankItemGrantAction::class)($this->guild, [
        'guild_bank_item_id' => $item->id, 'received_by_character_id' => $this->shadow->id,
    ], $this->officer);
    $partyItem = $this->postJson($partyUrl.'/storage/items', [
        'name' => 'Лук', 'quantity' => 1, 'actor_character_id' => $this->leader->id,
    ])->assertCreated()->json('data.id');
    $partyGrantId = $this->postJson($partyUrl.'/storage/grants', [
        'item_id' => $partyItem, 'quantity' => 1, 'received_by_character_id' => $partyShadowId,
        'granted_by_character_id' => $this->leader->id,
    ])->assertCreated()->json('data.id');

    $guildLink = $this->postJson($guildUrl."/shadow-members/{$this->shadow->id}/claim-link",
        $personal ? ['target_character_id' => $this->target->id] : [])->assertCreated()->json('path');
    if ($personal) {
        expect($guildLink)->toBeNull();
        $guildLink = Notification::where('user_id', $this->player->id)->latest('id')->value('link');
    }
    $partyLink = $this->postJson($partyUrl."/shadow-members/{$partyShadowId}/link")->assertCreated()->json('path');
    $this->actingAs($this->player);
    $confirmGuild = function () use ($guildLink) {
        $url = '/api/v1/shadow-claims/'.$this->shadow->id;
        $input = ['token' => parse_url($guildLink, PHP_URL_FRAGMENT)];
        $version = $this->postJson($url.'/preview', $input)->assertOk()
            ->assertJsonPath('existing_character.id', $this->target->id)->json('version');
        $this->postJson($url.'/confirm', $input + [
            'version' => $version, 'operation_id' => str_repeat('c', 32), 'confirmed' => true,
        ])->assertOk()->assertJsonPath('character_id', $this->target->id);
    };
    $confirmParty = function () use ($partyLink, $partyShadowId) {
        $url = '/api/v1/party-claims/'.$partyShadowId;
        $input = ['token' => parse_url($partyLink, PHP_URL_FRAGMENT)];
        $version = $this->postJson($url.'/preview', $input)->assertOk()
            ->assertJsonPath('target_name', $this->target->name)->json('version');
        $this->postJson($url.'/confirm', $input + ['version' => $version])->assertOk()->assertJsonPath('completed', true);
    };
    foreach ($guildFirst ? [$confirmGuild, $confirmParty] : [$confirmParty, $confirmGuild] as $confirm) {
        $confirm();
    }

    expect($this->player->characters()->sole()->id)->toBe($this->target->id)
        ->and($this->target->guildMember()->sole()->joined_at->equalTo($this->joined))->toBeTrue()
        ->and($this->target->constantPartyMemberships()->sole()->joined_at->equalTo($partyJoined))->toBeTrue()
        ->and($event->participants()->sole()->character_id)->toBe($this->target->id)
        ->and(($this->balance)($this->guild, $this->player->id))->toBe(80);
    $this->getJson($guildUrl."/bank/members/{$this->target->id}/grants")->assertOk()
        ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $guildGrant->id);
    $this->getJson($partyUrl."/storage/characters/{$this->target->id}/grants")->assertOk()
        ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $partyGrantId);
    $this->assertDatabaseMissing('characters', ['id' => $this->shadow->id]);
    $this->assertDatabaseMissing('characters', ['id' => $partyShadowId]);
})->with(['guild then party' => true, 'party then guild' => false])
    ->with(['matching nickname' => false, 'personal request with a different nickname' => true]);

it('requires explicit attendance, coefficient and raid choices and updates the other pool recipients', function () {
    $this->shadow->guildMember()->update(['dkp_coefficient' => 2]);
    $history = app(CreateEventHistoryAction::class)([
        'guild_id' => $this->guild->id, 'title' => 'Пул', 'dkp_base_points' => 120,
        'distribute_dkp_to_participants' => true,
        'participants' => [
            ['character_id' => $this->target->id, 'dkp_coefficient' => 1],
            ['character_id' => $this->shadow->id, 'dkp_coefficient' => 2],
            ['character_id' => $this->leader->id, 'dkp_coefficient' => 1],
        ],
    ]);
    $raid = Raid::create(['guild_id' => $this->guild->id, 'name' => 'Состав']);
    $raid->members()->attach([$this->shadow->id => ['slot_index' => 0], $this->target->id => ['slot_index' => 1]]);

    $preview = $this->merge->preview($this->guild, $this->shadow, $this->target);
    expect($preview)->toHaveKeys(['history_'.$history->id, 'raid_'.$raid->id, 'coefficient'])
        ->and($preview['history_'.$history->id]['shadow'])->toContain('30 → 40')
        ->and(fn () => ($this->merge)($this->guild, $this->shadow, $this->target))->toThrow(ValidationException::class)
        ->and($raid->members()->count())->toBe(2)
        ->and(($this->balance)($this->guild, $this->officer->id))->toBe(30);
    ($this->merge)($this->guild, $this->shadow, $this->target, [
        'history_'.$history->id => 'shadow', 'raid_'.$raid->id => 'target', 'coefficient' => 'shadow',
    ]);
    expect($history->participants()->count())->toBe(2)
        ->and($raid->members()->sole()->pivot->slot_index)->toBe(1)
        ->and($this->target->guildMember()->sole()->dkp_coefficient)->toBe('2.00')
        ->and(($this->balance)($this->guild, $this->officer->id))->toBe(40)
        ->and(($this->balance)($this->guild, $this->player->id))->toBe(80);
});

it('preserves a former guild attendance record and DKP when a legacy shared card is later claimed in a party', function () {
    $partyId = $this->actingAs($this->officer)->postJson('/api/v1/constant-parties', [
        'name' => 'Raiders', 'game_id' => $this->guild->game_id, 'leader_character_id' => $this->leader->id,
    ])->assertCreated()->json('data.id');
    ConstantParty::findOrFail($partyId)->members()->create(['character_id' => $this->shadow->id, 'joined_at' => $this->joined]);
    $history = app(CreateEventHistoryAction::class)([
        'guild_id' => $this->guild->id, 'title' => 'Рейд', 'dkp_base_points' => 80,
        'participants' => [['character_id' => $this->shadow->id]],
    ]);

    $this->deleteJson("/api/v1/guilds/{$this->guild->id}/shadow-members/{$this->shadow->id}")->assertNoContent();
    $path = $this->postJson("/api/v1/constant-parties/{$partyId}/shadow-members/{$this->shadow->id}/link")->assertCreated()->json('path');
    $claim = '/api/v1/party-claims/'.$this->shadow->id;
    $data = ['token' => parse_url($path, PHP_URL_FRAGMENT)];
    $version = $this->actingAs($this->player)->postJson($claim.'/preview', $data)->assertOk()->json('version');
    $this->postJson($claim.'/confirm', $data + ['version' => $version])->assertOk();
    $this->assertDatabaseMissing('characters', ['id' => $this->shadow->id]);
    $this->assertDatabaseHas('constant_party_members', ['constant_party_id' => $partyId, 'character_id' => $this->target->id, 'joined_at' => $this->joined]);
    expect($history->participants()->sole()->character_id)->toBe($this->target->id)
        ->and(($this->balance)($this->guild, $this->player->id))->toBe(80);
    app(UpdateEventHistoryAction::class)($history->fresh(), ['dkp_base_points' => 50]);
    expect(($this->balance)($this->guild, $this->player->id))->toBe(50);
});

it('keeps debts and independently accounts for two shadows with the same name', function () {
    $other = $this->shadow->replicate();
    $other->save();
    GuildMember::create(['guild_id' => $this->guild->id, 'character_id' => $other->id]);
    $base = "/api/v1/guilds/{$this->guild->id}/members/";
    $this->actingAs($this->officer)->postJson($base.$other->id.'/dkp/adjust', ['amount' => 10])->assertCreated();
    $this->postJson($base.$this->shadow->id.'/dkp/adjust', ['amount' => -25])->assertCreated();
    ($this->merge)($this->guild, $this->shadow, $this->target);
    expect(($this->balance)($this->guild, null, $other->id))->toBe(10)
        ->and(($this->balance)($this->guild, $this->player->id))->toBe(-25);
});

it('keeps personal tags, unions guild tags, and preserves the role of the existing account', function () {
    $role = GuildRole::create(['guild_id' => $this->guild->id, 'name' => 'Офицер', 'slug' => 'officer']);
    $this->target->guildMember()->update(['guild_role_id' => $role->id]);
    $personal = Tag::create(['name' => 'Личный']);
    $shared = Tag::create(['name' => 'Рейдер']);
    $old = Tag::create(['name' => 'Банк']);
    $this->target->tags()->attach($personal->id);
    $this->target->characterGuildTags()->attach($shared->id, ['guild_id' => $this->guild->id]);
    $this->shadow->characterGuildTags()->attach([$shared->id, $old->id], ['guild_id' => $this->guild->id]);

    ($this->merge)($this->guild, $this->shadow, $this->target);
    expect($this->target->tags()->sole()->id)->toBe($personal->id)
        ->and($this->target->characterGuildTags()->orderBy('tags.id')->pluck('tags.id')->all())->toBe([$shared->id, $old->id])
        ->and($this->target->guildMember()->sole()->guild_role_id)->toBe($role->id);
});

it('keeps each unowned character distinct in child raids and requires a registered raid leader', function () {
    $base = "/api/v1/guilds/{$this->guild->id}/raids";
    $this->actingAs($this->officer)->postJson($base, ['name' => 'Рейд', 'leader_character_id' => $this->shadow->id])
        ->assertUnprocessable()->assertJsonValidationErrors('leader_character_id');
    $parent = Raid::create(['guild_id' => $this->guild->id, 'name' => 'Рейд']);
    $raid = Raid::create(['guild_id' => $this->guild->id, 'parent_id' => $parent->id, 'name' => 'Маги']);
    $this->patchJson($base.'/'.$raid->id, ['leader_character_id' => $this->shadow->id])
        ->assertUnprocessable()->assertJsonValidationErrors('leader_character_id');
    $other = $this->shadow->replicate();
    $other->save();
    GuildMember::create(['guild_id' => $this->guild->id, 'character_id' => $other->id]);
    $raid->members()->attach([$other->id, $this->shadow->id]);

    $groups = $this->getJson($base.'/'.$parent->id.'/descendant-users')->assertOk()->json('data');
    expect($groups)->toHaveCount(2);
    foreach ($groups as $group) {
        expect($group['user_id'])->toBeNull()->and($group['characters'])->toHaveCount(1);
    }
});

it('rejects stale attendance and bank writes after a duplicate card has been merged', function () {
    ($this->merge)($this->guild, $this->shadow, $this->target);
    $item = GuildBankItem::create(['guild_id' => $this->guild->id, 'name' => 'Руна', 'dkp_cost' => 0, 'quantity' => 1]);

    expect(fn () => app(CreateGuildBankItemGrantAction::class)($this->guild, [
        'guild_bank_item_id' => $item->id,
        'received_by_character_id' => $this->shadow->id,
    ], $this->officer))->toThrow(ValidationException::class)
        ->and(fn () => app(CreateEventHistoryAction::class)([
            'guild_id' => $this->guild->id,
            'title' => 'Запоздалое сохранение',
            'participants' => [['character_id' => $this->shadow->id]],
        ]))->toThrow(ValidationException::class)
        ->and($item->fresh()->quantity)->toBe(1);
});

it('accepts calendar responses only from an owned roster character', function () {
    $base = "/api/v1/guilds/{$this->guild->id}/events";
    $data = ['starts_at' => now()->addHour()->toISOString(), 'title' => 'Сбор'];
    $this->actingAs($this->officer)->postJson($base, $data + ['character_id' => $this->shadow->id])
        ->assertUnprocessable()->assertJsonValidationErrors('character_id');
    $event = Event::create(['guild_id' => $this->guild->id] + $data);
    $this->postJson($base.'/'.$event->id.'/decline', ['character_id' => $this->shadow->id])
        ->assertUnprocessable()->assertJsonValidationErrors('character_id');
    $this->postJson($base.'/'.$event->id.'/decline', ['character_id' => $this->leader->id])
        ->assertOk();
    expect($event->participants()->pluck('character_id')->all())->toBe([$this->leader->id]);
});

it('does not award retroactive points for a duplicate visit recorded while DKP was disabled', function () {
    $this->guild->update(['dkp_enabled' => false]);
    $history = app(CreateEventHistoryAction::class)([
        'guild_id' => $this->guild->id,
        'title' => 'Рейд без начислений',
        'dkp_base_points' => 100,
        'participants' => [
            ['character_id' => $this->shadow->id],
            ['character_id' => $this->target->id],
        ],
    ]);
    $this->guild->update(['dkp_enabled' => true]);
    $key = 'history_'.$history->id;
    $preview = $this->merge->preview($this->guild, $this->shadow, $this->target);
    expect($preview[$key]['shadow'])->toContain('Начислений по событию нет');
    ($this->merge)($this->guild, $this->shadow, $this->target, [$key => 'shadow']);
    expect($history->participants()->count())->toBe(1)
        ->and(($this->balance)($this->guild, $this->player->id))->toBe(0);
});
