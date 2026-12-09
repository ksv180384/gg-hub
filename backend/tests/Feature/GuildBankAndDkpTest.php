<?php

use Domains\Access\Enums\PermissionScope;
use Domains\Access\Models\GuildRole;
use Domains\Access\Models\Permission;
use Domains\Access\Models\PermissionGroup;
use Domains\Character\Models\Character;
use Domains\Event\Models\EventHistory;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Guild\Models\Guild;
use Domains\Guild\Models\GuildMember;
use Domains\GuildAuction\Actions\CloseGuildAuctionLotAction;
use Domains\GuildAuction\Models\GuildAuctionLot;
use Domains\GuildBank\Models\GuildBankItem;
use Domains\GuildBank\Models\GuildBankItemGrant;
use Domains\GuildBank\Models\GuildBankItemTier;
use Domains\GuildDkp\Models\GuildDkpLedgerEntry;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

use function Pest\Laravel\actingAs;

uses(RefreshDatabase::class);

function seedGuildBankPermissions(): void
{
    $bankGroup = PermissionGroup::query()->firstOrCreate(
        [
            'scope' => PermissionScope::Guild,
            'slug' => 'bank',
        ],
        [
            'name' => 'Хранилище гильдии',
        ]
    );

    foreach ([
        ['slug' => 'dobavliat-predmety', 'name' => 'Добавлять предметы'],
        ['slug' => 'udaliat-predmety', 'name' => 'Удалять предметы'],
        ['slug' => 'peredavat-predmety-polzovateliam', 'name' => 'Передавать предметы пользователям'],
    ] as $permission) {
        Permission::query()->firstOrCreate(
            [
                'scope' => PermissionScope::Guild,
                'slug' => $permission['slug'],
            ],
            [
                'name' => $permission['name'],
                'description' => $permission['name'],
                'permission_group_id' => $bankGroup->id,
            ]
        );
    }
}

function seedMinimalGuildContext(): array
{
    seedGuildBankPermissions();

    $user = User::factory()->create();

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
        'name' => 'Test Server',
        'slug' => 'test-server',
        'is_active' => true,
    ]);
    $guild = Guild::query()->create([
        'game_id' => $game->id,
        'localization_id' => $loc->id,
        'server_id' => $server->id,
        'name' => 'Guild A',
        'slug' => 'guild-a',
        'owner_id' => $user->id,
        'is_recruiting' => false,
        'dkp_enabled' => true,
    ]);
    $char = Character::query()->create([
        'user_id' => $user->id,
        'game_id' => $game->id,
        'localization_id' => $loc->id,
        'server_id' => $server->id,
        'name' => 'Char A',
        'use_profile_avatar' => false,
        'is_main' => true,
    ]);
    GuildMember::query()->create([
        'guild_id' => $guild->id,
        'character_id' => $char->id,
        'joined_at' => now(),
    ]);

    return compact('user', 'game', 'loc', 'server', 'guild', 'char');
}

it('allows guild leader to create item and grant it', function () {
    $ctx = seedMinimalGuildContext();

    // лидер гильдии получает все guild-scope права по логике проекта
    $ctx['guild']->update(['leader_character_id' => $ctx['char']->id]);

    $tierResponse = actingAs($ctx['user'])
        ->postJson("/api/v1/guilds/{$ctx['guild']->id}/bank/tiers", [
            'name' => '2',
            'color' => '#ff0000',
        ])
        ->assertCreated()
        ->assertJsonPath('data.name', '2')
        ->assertJsonPath('data.color', '#ff0000');

    $tierId = $tierResponse->json('data.id');

    actingAs($ctx['user'])
        ->postJson("/api/v1/guilds/{$ctx['guild']->id}/bank/items", [
            'name' => 'Sword of Test',
            'guild_bank_item_tier_id' => $tierId,
            'dkp_cost' => 10,
        ])
        ->assertCreated()
        ->assertJsonFragment(['name' => 'Sword of Test'])
        ->assertJsonPath('data.guild_bank_item_tier_id', $tierId)
        ->assertJsonPath('data.tier.id', $tierId)
        ->assertJsonMissingPath('data.color');

    $itemId = GuildBankItem::query()->where('guild_id', $ctx['guild']->id)->value('id');
    expect($itemId)->not()->toBeNull();

    actingAs($ctx['user'])
        ->postJson("/api/v1/guilds/{$ctx['guild']->id}/bank/grants", [
            'guild_bank_item_id' => $itemId,
            'received_by_character_id' => $ctx['char']->id,
            'reason' => 'За вклад в рейд',
            'confirm_negative_balance' => true,
        ])
        ->assertCreated()
        ->assertJsonPath('data.quantity', 1)
        ->assertJsonPath('data.dkp_charged', 10)
        ->assertJsonFragment(['reason' => 'За вклад в рейд']);

    expect(GuildBankItemGrant::query()->where('guild_id', $ctx['guild']->id)->count())->toBe(1);
});

it('revokes grant and restores item quantity with permission', function () {
    $ctx = seedMinimalGuildContext();
    $ctx['guild']->update(['leader_character_id' => $ctx['char']->id]);

    actingAs($ctx['user'])
        ->postJson("/api/v1/guilds/{$ctx['guild']->id}/bank/items", [
            'name' => 'Limited Sword',
            'quantity' => 2,
        ])
        ->assertCreated();

    $item = GuildBankItem::query()->where('guild_id', $ctx['guild']->id)->first();
    expect($item)->not()->toBeNull();
    expect($item->quantity)->toBe(2);

    actingAs($ctx['user'])
        ->postJson("/api/v1/guilds/{$ctx['guild']->id}/bank/grants", [
            'guild_bank_item_id' => $item->id,
            'received_by_character_id' => $ctx['char']->id,
            'reason' => 'Тест',
        ])
        ->assertCreated();

    $item->refresh();
    expect($item->quantity)->toBe(1);

    $grantId = GuildBankItemGrant::query()->where('guild_id', $ctx['guild']->id)->value('id');
    expect($grantId)->not()->toBeNull();

    actingAs($ctx['user'])
        ->deleteJson("/api/v1/guilds/{$ctx['guild']->id}/bank/grants/{$grantId}")
        ->assertSuccessful()
        ->assertJsonPath('data.id', $grantId)
        ->assertJsonFragment(['message' => 'Выдача отменена.']);

    $item->refresh();
    expect($item->quantity)->toBe(2);

    expect(GuildBankItemGrant::query()->whereKey($grantId)->exists())->toBeFalse();
});

it('forbids revoking grant without peredavat permission', function () {
    $ctx = seedMinimalGuildContext();
    $role = GuildRole::query()->create([
        'guild_id' => $ctx['guild']->id,
        'name' => 'Member',
        'slug' => 'member',
    ]);
    GuildMember::query()
        ->where('guild_id', $ctx['guild']->id)
        ->where('character_id', $ctx['char']->id)
        ->update(['guild_role_id' => $role->id]);

    $item = GuildBankItem::query()->create([
        'guild_id' => $ctx['guild']->id,
        'name' => 'Item',
        'description' => null,
        'guild_bank_item_tier_id' => null,
        'dkp_cost' => null,
        'quantity' => null,
    ]);
    $grant = GuildBankItemGrant::query()->create([
        'guild_id' => $ctx['guild']->id,
        'guild_bank_item_id' => $item->id,
        'received_by_character_id' => $ctx['char']->id,
        'granted_by_character_id' => null,
        'reason' => 'x',
        'granted_at' => now(),
    ]);

    actingAs($ctx['user'])
        ->deleteJson("/api/v1/guilds/{$ctx['guild']->id}/bank/grants/{$grant->id}")
        ->assertForbidden();
});

it('paginates grants for one member newest first with a stable order for equal dates', function () {
    $ctx = seedMinimalGuildContext();
    $guild = $ctx['guild'];
    $character = $ctx['char'];
    $item = GuildBankItem::create(['guild_id' => $guild->id, 'name' => 'Посох']);
    $record = [
        'guild_id' => $guild->id, 'guild_bank_item_id' => $item->id, 'received_by_character_id' => $character->id,
        'reason' => 'За участие в осаде',
    ];
    $date = now()->startOfSecond();
    $ids = [];
    for ($i = 0; $i < 6; $i++) {
        $ids[] = GuildBankItemGrant::create($record + ['granted_at' => $date])->id;
    }
    $oldest = GuildBankItemGrant::create($record + ['granted_at' => $date->copy()->subWeek()]);
    $other = Character::create($character->only('game_id', 'server_id', 'localization_id', 'user_id') + ['name' => 'Other']);
    GuildBankItemGrant::create(['received_by_character_id' => $other->id, 'granted_at' => $date] + $record);
    $otherGuild = Guild::create($guild->only('game_id', 'server_id', 'localization_id', 'owner_id') + ['name' => 'West', 'slug' => 'west']);
    $otherItem = GuildBankItem::create(['guild_id' => $otherGuild->id, 'name' => 'Лук']);
    GuildBankItemGrant::create(['guild_id' => $otherGuild->id, 'guild_bank_item_id' => $otherItem->id, 'granted_at' => $date] + $record);

    $url = "/api/v1/guilds/{$guild->id}/bank/members/{$character->id}/grants";
    $this->getJson($url.'?page=1')->assertUnauthorized();
    actingAs($ctx['user'])->getJson($url.'?page=0')->assertUnprocessable()->assertJsonValidationErrors('page');
    $first = $this->getJson($url.'?page=1')->assertOk()->assertJsonPath('meta.total', 7)->assertJsonPath('meta.last_page', 2)
        ->assertJsonPath('data.0.item.name', 'Посох')->json('data');
    $last = $this->getJson($url.'?page=2')->assertOk()->assertJsonPath('meta.current_page', 2)->json('data');
    expect(array_column($first, 'id'))->toBe(array_slice(array_reverse($ids), 0, 5))
        ->and(array_column($last, 'id'))->toBe([$ids[0], $oldest->id]);
    $this->getJson($url.'?page=3')->assertOk()->assertJsonCount(0, 'data');
    $this->getJson($url)->assertOk()->assertJsonCount(7, 'data');
});

it('removes grant from member bank list after revoke', function () {
    $ctx = seedMinimalGuildContext();
    $ctx['guild']->update(['leader_character_id' => $ctx['char']->id]);

    $item = GuildBankItem::query()->create([
        'guild_id' => $ctx['guild']->id,
        'name' => 'Item',
        'description' => null,
        'guild_bank_item_tier_id' => null,
        'dkp_cost' => null,
        'quantity' => null,
    ]);
    $grant = GuildBankItemGrant::query()->create([
        'guild_id' => $ctx['guild']->id,
        'guild_bank_item_id' => $item->id,
        'received_by_character_id' => $ctx['char']->id,
        'granted_by_character_id' => null,
        'reason' => 'active',
        'granted_at' => now()->subHour(),
    ]);

    actingAs($ctx['user'])
        ->getJson("/api/v1/guilds/{$ctx['guild']->id}/bank/members/{$ctx['char']->id}/grants")
        ->assertSuccessful()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.reason', 'active');

    actingAs($ctx['user'])
        ->deleteJson("/api/v1/guilds/{$ctx['guild']->id}/bank/grants/{$grant->id}")
        ->assertSuccessful();

    actingAs($ctx['user'])
        ->getJson("/api/v1/guilds/{$ctx['guild']->id}/bank/members/{$ctx['char']->id}/grants")
        ->assertSuccessful()
        ->assertJsonCount(0, 'data');
});

it('forbids deleting bank item while it has active grants', function () {
    $ctx = seedMinimalGuildContext();
    $ctx['guild']->update(['leader_character_id' => $ctx['char']->id]);

    actingAs($ctx['user'])
        ->postJson("/api/v1/guilds/{$ctx['guild']->id}/bank/items", ['name' => 'To delete'])
        ->assertCreated();

    $itemId = GuildBankItem::query()->where('guild_id', $ctx['guild']->id)->value('id');
    expect($itemId)->not()->toBeNull();

    actingAs($ctx['user'])
        ->postJson("/api/v1/guilds/{$ctx['guild']->id}/bank/grants", [
            'guild_bank_item_id' => $itemId,
            'received_by_character_id' => $ctx['char']->id,
            'reason' => 'x',
        ])
        ->assertCreated();

    actingAs($ctx['user'])
        ->deleteJson("/api/v1/guilds/{$ctx['guild']->id}/bank/items/{$itemId}")
        ->assertStatus(422)
        ->assertJsonFragment(['message' => 'Нельзя удалить предмет: у него есть активные выдачи. Сначала отмените выдачи в истории.']);

    expect(GuildBankItem::query()->whereKey($itemId)->exists())->toBeTrue();
});

it('allows deleting bank item after active grants are revoked', function () {
    $ctx = seedMinimalGuildContext();
    $ctx['guild']->update(['leader_character_id' => $ctx['char']->id]);

    actingAs($ctx['user'])
        ->postJson("/api/v1/guilds/{$ctx['guild']->id}/bank/items", ['name' => 'Revoke then delete'])
        ->assertCreated();

    $item = GuildBankItem::query()->where('guild_id', $ctx['guild']->id)->first();
    expect($item)->not()->toBeNull();

    actingAs($ctx['user'])
        ->postJson("/api/v1/guilds/{$ctx['guild']->id}/bank/grants", [
            'guild_bank_item_id' => $item->id,
            'received_by_character_id' => $ctx['char']->id,
            'reason' => 'x',
        ])
        ->assertCreated();

    $grantId = GuildBankItemGrant::query()->where('guild_bank_item_id', $item->id)->value('id');
    actingAs($ctx['user'])
        ->deleteJson("/api/v1/guilds/{$ctx['guild']->id}/bank/grants/{$grantId}")
        ->assertSuccessful();

    actingAs($ctx['user'])
        ->deleteJson("/api/v1/guilds/{$ctx['guild']->id}/bank/items/{$item->id}")
        ->assertSuccessful();

    expect(GuildBankItem::query()->whereKey($item->id)->exists())->toBeFalse();
});

it('forbids creating item without guild permission (not leader)', function () {
    $ctx = seedMinimalGuildContext();

    // создадим роль без прав и назначим её пользователю как участнику (лидер не задан)
    $role = GuildRole::query()->create([
        'guild_id' => $ctx['guild']->id,
        'name' => 'Member',
        'slug' => 'member',
    ]);
    GuildMember::query()
        ->where('guild_id', $ctx['guild']->id)
        ->where('character_id', $ctx['char']->id)
        ->update(['guild_role_id' => $role->id]);

    actingAs($ctx['user'])
        ->postJson("/api/v1/guilds/{$ctx['guild']->id}/bank/items", [
            'name' => 'Forbidden item',
        ])
        ->assertForbidden();
});

it('returns only bank page context fields for guild members', function () {
    $ctx = seedMinimalGuildContext();
    $ctx['guild']->update(['leader_character_id' => $ctx['char']->id, 'dkp_enabled' => true]);

    actingAs($ctx['user'])
        ->getJson("/api/v1/guilds/{$ctx['guild']->id}/bank/context")
        ->assertSuccessful()
        ->assertJsonPath('data.dkp_enabled', true)
        ->assertJsonPath('data.my_dkp_balance', 0)
        ->assertJsonPath('data.my_permission_slugs', fn ($slugs) => is_array($slugs) && count($slugs) > 0)
        ->assertJsonMissingPath('data.name')
        ->assertJsonMissingPath('data.logo_url');
});

it('returns only fields needed to render bank lists', function () {
    $ctx = seedMinimalGuildContext();
    $ctx['guild']->update(['leader_character_id' => $ctx['char']->id]);

    $tier = GuildBankItemTier::query()->create([
        'guild_id' => $ctx['guild']->id,
        'name' => 'Epic',
        'color' => '#8B5CF6FF',
    ]);

    $item = GuildBankItem::query()->create([
        'guild_id' => $ctx['guild']->id,
        'name' => 'Sword',
        'description' => 'Sharp',
        'guild_bank_item_tier_id' => $tier->id,
        'dkp_cost' => 10,
        'quantity' => 5,
    ]);

    GuildBankItemGrant::query()->create([
        'guild_id' => $ctx['guild']->id,
        'guild_bank_item_id' => $item->id,
        'received_by_character_id' => $ctx['char']->id,
        'granted_by_character_id' => $ctx['char']->id,
        'reason' => 'Raid',
        'granted_at' => now(),
    ]);

    actingAs($ctx['user'])
        ->getJson("/api/v1/guilds/{$ctx['guild']->id}/bank/items")
        ->assertSuccessful()
        ->assertJsonPath('data.0.name', 'Sword')
        ->assertJsonPath('data.0.grants_count', 1)
        ->assertJsonPath('data.0.tier.name', 'Epic')
        ->assertJsonMissingPath('data.0.guild_id')
        ->assertJsonMissingPath('data.0.created_at')
        ->assertJsonMissingPath('data.0.last_granted_at')
        ->assertJsonMissingPath('data.0.tier.guild_id');

    actingAs($ctx['user'])
        ->getJson("/api/v1/guilds/{$ctx['guild']->id}/bank/tiers")
        ->assertSuccessful()
        ->assertJsonPath('data.0.items_count', 1)
        ->assertJsonMissingPath('data.0.guild_id')
        ->assertJsonMissingPath('data.0.created_at');

    actingAs($ctx['user'])
        ->getJson("/api/v1/guilds/{$ctx['guild']->id}/bank/items/{$item->id}/grants")
        ->assertSuccessful()
        ->assertJsonPath('data.0.reason', 'Raid')
        ->assertJsonPath('data.0.received_by_character.name', 'Char A')
        ->assertJsonMissingPath('data.0.guild_id')
        ->assertJsonMissingPath('data.0.item')
        ->assertJsonMissingPath('data.0.created_at');
});

it('lists and deletes guild bank tiers when they are not linked to items', function () {
    $ctx = seedMinimalGuildContext();
    $ctx['guild']->update(['leader_character_id' => $ctx['char']->id]);

    actingAs($ctx['user'])
        ->postJson("/api/v1/guilds/{$ctx['guild']->id}/bank/tiers", [
            'name' => 'Epic',
            'color' => '#8B5CF6FF',
        ])
        ->assertCreated();

    $tier = GuildBankItemTier::query()->where('guild_id', $ctx['guild']->id)->first();
    expect($tier)->not()->toBeNull();

    actingAs($ctx['user'])
        ->getJson("/api/v1/guilds/{$ctx['guild']->id}/bank/tiers")
        ->assertSuccessful()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.items_count', 0);

    actingAs($ctx['user'])
        ->deleteJson("/api/v1/guilds/{$ctx['guild']->id}/bank/tiers/{$tier->id}")
        ->assertNoContent();

    expect(GuildBankItemTier::query()->whereKey($tier->id)->exists())->toBeFalse();
});

it('forbids deleting guild bank tier linked to an item', function () {
    $ctx = seedMinimalGuildContext();
    $ctx['guild']->update(['leader_character_id' => $ctx['char']->id]);

    $tier = GuildBankItemTier::query()->create([
        'guild_id' => $ctx['guild']->id,
        'name' => 'Rare',
        'color' => '#3B82F6FF',
    ]);

    GuildBankItem::query()->create([
        'guild_id' => $ctx['guild']->id,
        'name' => 'Linked item',
        'description' => null,
        'guild_bank_item_tier_id' => $tier->id,
        'dkp_cost' => null,
        'quantity' => null,
    ]);

    actingAs($ctx['user'])
        ->deleteJson("/api/v1/guilds/{$ctx['guild']->id}/bank/tiers/{$tier->id}")
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['tier']);

    expect(GuildBankItemTier::query()->whereKey($tier->id)->exists())->toBeTrue();
});

it('returns dkp fields for event history when dkp is enabled', function () {
    $ctx = seedMinimalGuildContext();
    $ctx['guild']->update(['leader_character_id' => $ctx['char']->id]);

    /** @var EventHistory $history */
    $history = EventHistory::query()->create([
        'guild_id' => $ctx['guild']->id,
        'event_history_title_id' => null,
        'description' => null,
        'occurred_at' => now(),
        'dkp_base_points' => 10,
    ]);

    actingAs($ctx['user'])
        ->getJson("/api/v1/guilds/{$ctx['guild']->id}/event-history/{$history->id}")
        ->assertSuccessful()
        ->assertJsonPath('dkp.base_points', 10);
});

it('creates an auction lot with quantity and reserves that stock', function () {
    $ctx = seedMinimalGuildContext();
    $ctx['guild']->update(['leader_character_id' => $ctx['char']->id]);

    $auctionGroup = PermissionGroup::query()->firstOrCreate(
        [
            'scope' => PermissionScope::Guild,
            'slug' => 'auction',
        ],
        [
            'name' => 'Аукцион',
        ]
    );
    Permission::query()->firstOrCreate(
        [
            'scope' => PermissionScope::Guild,
            'slug' => 'dobavliat-predmety-na-aukcion',
        ],
        [
            'name' => 'Добавлять лоты',
            'description' => 'Добавлять лоты',
            'permission_group_id' => $auctionGroup->id,
        ]
    );

    $item = GuildBankItem::query()->create([
        'guild_id' => $ctx['guild']->id,
        'name' => 'Stack of Test Items',
        'quantity' => 5,
        'dkp_cost' => 10,
    ]);

    $payload = [
        'ends_at' => now()->addHour()->toIso8601String(),
        'lots' => [[
            'guild_bank_item_id' => $item->id,
            'quantity' => 3,
            'start_price' => 10,
        ]],
    ];

    actingAs($ctx['user'])
        ->postJson("/api/v1/guilds/{$ctx['guild']->id}/auction/lots", $payload)
        ->assertOk()
        ->assertJsonPath('data.0.quantity', 3);

    $lot = GuildAuctionLot::query()->where('guild_id', $ctx['guild']->id)->firstOrFail();
    expect($lot->quantity)->toBe(3)
        ->and($lot->stock_reserved_at)->not->toBeNull();

    $item->refresh();
    expect($item->quantity)->toBe(2);

    actingAs($ctx['user'])
        ->postJson("/api/v1/guilds/{$ctx['guild']->id}/auction/lots", $payload)
        ->assertUnprocessable();

    app(CloseGuildAuctionLotAction::class)($ctx['guild'], $lot, $ctx['user']);

    $item->refresh();
    expect($item->quantity)->toBe(5);

    actingAs($ctx['user'])
        ->postJson("/api/v1/guilds/{$ctx['guild']->id}/auction/lots", $payload)
        ->assertOk();

    $winningLot = GuildAuctionLot::query()
        ->where('guild_id', $ctx['guild']->id)
        ->where('status', GuildAuctionLot::STATUS_ACTIVE)
        ->firstOrFail();
    $winningLot->update([
        'current_bid_amount' => 10,
        'current_bid_user_id' => $ctx['user']->id,
        'current_bid_character_id' => $ctx['char']->id,
    ]);

    app(CloseGuildAuctionLotAction::class)($ctx['guild'], $winningLot, $ctx['user']);

    $item->refresh();
    expect($item->quantity)->toBe(2)
        ->and(GuildBankItemGrant::query()->latest('id')->value('quantity'))->toBe(3);
});

it('paginates closed auction lots by 50 in closing date order', function () {
    $ctx = seedMinimalGuildContext();

    $item = GuildBankItem::query()->create([
        'guild_id' => $ctx['guild']->id,
        'name' => 'Auction history item',
        'quantity' => null,
        'dkp_cost' => 10,
    ]);

    $lotIds = [];
    for ($index = 0; $index < 51; $index++) {
        $closedAt = now()->subMinutes($index);
        $lotIds[] = GuildAuctionLot::query()->create([
            'guild_id' => $ctx['guild']->id,
            'guild_bank_item_id' => $item->id,
            'quantity' => 1,
            'start_price' => 10,
            'status' => GuildAuctionLot::STATUS_CLOSED,
            'ends_at' => $closedAt,
            'closed_at' => $closedAt,
        ])->id;
    }

    actingAs($ctx['user'])
        ->getJson("/api/v1/guilds/{$ctx['guild']->id}/auction/history")
        ->assertSuccessful()
        ->assertJsonCount(50, 'data')
        ->assertJsonPath('data.0.id', $lotIds[0])
        ->assertJsonPath('meta.current_page', 1)
        ->assertJsonPath('meta.last_page', 2)
        ->assertJsonPath('meta.per_page', 50)
        ->assertJsonPath('meta.total', 51);

    actingAs($ctx['user'])
        ->getJson("/api/v1/guilds/{$ctx['guild']->id}/auction/history?page=2")
        ->assertSuccessful()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $lotIds[50])
        ->assertJsonPath('meta.current_page', 2);
    actingAs($ctx['user'])
        ->getJson("/api/v1/guilds/{$ctx['guild']->id}/auction/history?sort=asc")
        ->assertSuccessful()
        ->assertJsonCount(50, 'data')
        ->assertJsonPath('data.0.id', $lotIds[50]);
});

it('filters DKP by the exact recipient within the guild before sorting and pagination', function () {
    $this->freezeSecond();
    ['guild' => $guild, 'user' => $user, 'char' => $character] = seedMinimalGuildContext();
    $otherUser = User::factory()->create();
    $otherGuild = $guild->replicate()->fill(['slug' => 'guild-b', 'name' => 'Guild B']);
    $otherGuild->save();
    $shadow = Character::query()->create([
        'game_id' => $guild->game_id,
        'server_id' => $guild->server_id,
        'localization_id' => $guild->localization_id,
        'name' => 'Shadow recipient',
        'shadow_guild_id' => $guild->id,
    ]);
    $record = fn (array $overrides = []) => GuildDkpLedgerEntry::query()->create(array_merge([
        'guild_id' => $guild->id,
        'user_id' => $user->id,
        'source' => 'manual',
        'occurred_at' => '2026-10-01 10:00:00',
        'amount' => 5,
        'balance_after' => 5,
    ], $overrides));

    $first = $record(['character_id' => $character->id]);
    $cutoff = now()->subYearNoOverflow();
    $first->forceFill(['created_at' => $cutoff->copy()->addSecond()])->save();
    $record()->forceFill(['created_at' => $cutoff])->save();
    $second = $record();
    $record(['source' => 'event']);
    $record(['user_id' => $otherUser->id, 'actor_user_id' => $user->id]);
    $record(['guild_id' => $otherGuild->id]);
    $temporary = $record(['user_id' => null, 'shadow_character_id' => $shadow->id, 'character_id' => $shadow->id]);

    $url = "/api/v1/guilds/{$guild->id}/dkp/ledger";
    $filtered = "{$url}?user_id={$user->id}&source=manual&per_page=1";
    actingAs($user)->getJson($filtered)
        ->assertOk()
        ->assertJsonPath('meta.total', 2)
        ->assertJsonPath('data.0.id', $second->id);
    $this->getJson($filtered.'&page=2')
        ->assertOk()
        ->assertJsonPath('data.0.id', $first->id);
    $this->getJson("{$url}?shadow_character_id={$shadow->id}")
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $temporary->id);
    $this->getJson("{$url}?user_id=999999")
        ->assertOk()
        ->assertJsonCount(0, 'data');

    foreach (['user_id=0', 'shadow_character_id=invalid', 'user_id=1&shadow_character_id=1'] as $invalid) {
        $this->getJson($url.'?'.$invalid)->assertUnprocessable();
    }
    actingAs($otherUser)->getJson($filtered)->assertNotFound();
});

it('refunds the original DKP charge and restores stock when a batch is returned six months later', function () {
    ['guild' => $guild, 'user' => $user, 'char' => $member] = seedMinimalGuildContext();
    $guild->update(['leader_character_id' => $member->id]);
    $item = GuildBankItem::query()->create([
        'guild_id' => $guild->id,
        'name' => 'Potion',
        'quantity' => 3,
        'dkp_cost' => 7,
    ]);
    $bank = "/api/v1/guilds/{$guild->id}/bank";
    $payload = ['guild_bank_item_id' => $item->id, 'received_by_character_id' => $member->id, 'quantity' => 3];

    actingAs($user)->postJson($bank.'/grants', $payload)
        ->assertUnprocessable()
        ->assertJsonPath('data.charged', 21)
        ->assertJsonPath('data.balance_after', -21);
    expect($item->fresh()->quantity)->toBe(3);
    $this->assertDatabaseCount('guild_bank_item_grants', 0);
    $this->assertDatabaseCount('guild_dkp_ledger_entries', 0);

    $id = $this->postJson($bank.'/grants', $payload + ['confirm_negative_balance' => true])
        ->assertCreated()
        ->assertJsonPath('data.quantity', 3)
        ->assertJsonPath('data.item.quantity', 0)
        ->assertJsonPath('data.dkp_charged', 21)
        ->json('data.id');
    $this->getJson($bank.'/items')->assertOk()
        ->assertJsonPath('data.0.grants_count', 1)
        ->assertJsonPath('data.0.granted_quantity', 3);
    $this->getJson("{$bank}/items/{$item->id}/grants")->assertOk()->assertJsonPath('data.0.quantity', 3);
    $this->postJson($bank.'/grants', $payload)->assertUnprocessable()->assertJsonValidationErrors('quantity');
    $this->assertDatabaseCount('guild_bank_item_grants', 1);
    $this->assertDatabaseHas('guild_dkp_ledger_entries', ['guild_bank_item_grant_id' => $id, 'amount' => -21]);

    $this->travelTo(now()->addMonthsNoOverflow(6));
    $this->artisan('community:prune-history')->assertSuccessful();
    $ledger = "/api/v1/guilds/{$guild->id}/dkp/ledger";
    $this->getJson($ledger)->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.amount', -21);

    $item->update(['dkp_cost' => 50]);
    $this->deleteJson("{$bank}/grants/{$id}")->assertOk();
    $this->getJson($bank.'/items')->assertOk()
        ->assertJsonPath('data.0.quantity', 3)
        ->assertJsonPath('data.0.granted_quantity', 0);
    $this->assertDatabaseHas('guild_dkp_ledger_entries', ['source' => 'bank_grant_revoke', 'amount' => 21, 'balance_after' => 0]);
    $this->deleteJson("{$bank}/grants/{$id}")->assertNotFound();
    $this->getJson($ledger)->assertOk()
        ->assertJsonCount(2, 'data')
        ->assertJsonPath('data.0.source', 'bank_grant_revoke')
        ->assertJsonPath('data.0.user.id', $user->id)
        ->assertJsonPath('data.0.balance_after', 0)
        ->assertJsonPath('data.1.amount', -21);
    $this->assertDatabaseHas('guild_user_dkp_balances', ['guild_id' => $guild->id, 'user_id' => $user->id, 'balance' => 0]);
});

it('validates batch quantity and DKP limits before changing the warehouse or balance', function () {
    ['guild' => $guild, 'user' => $user, 'char' => $member] = seedMinimalGuildContext();
    $item = GuildBankItem::query()->create([
        'guild_id' => $guild->id,
        'name' => 'Raid supplies',
        'quantity' => 2,
        'dkp_cost' => 1_000_000_000,
    ]);
    $url = "/api/v1/guilds/{$guild->id}/bank/grants";
    $payload = [
        'guild_bank_item_id' => $item->id,
        'received_by_character_id' => $member->id,
        'confirm_negative_balance' => true,
    ];
    actingAs($user)->postJson($url, $payload + ['quantity' => 2])->assertForbidden();
    $guild->update(['leader_character_id' => $member->id]);

    foreach ([null, 0, -1, 1.5, 3, 1_000_000_001] as $quantity) {
        $this->postJson($url, $payload + ['quantity' => $quantity])
            ->assertUnprocessable()->assertJsonValidationErrors('quantity');
    }
    expect($item->fresh()->quantity)->toBe(2);
    $item->update(['quantity' => null]);
    $this->postJson($url, $payload + ['quantity' => 3])->assertUnprocessable()->assertJsonValidationErrors('quantity');
    $this->assertDatabaseCount('guild_bank_item_grants', 0);
    $this->assertDatabaseCount('guild_dkp_ledger_entries', 0);

    $this->postJson($url, $payload + ['quantity' => 2])->assertCreated()->assertJsonPath('data.dkp_charged', 2_000_000_000);
    $this->postJson($url, $payload + ['quantity' => 1])->assertUnprocessable()->assertJsonValidationErrors('quantity');
    $guild->update(['dkp_enabled' => false]);
    $id = $this->postJson($url, $payload + ['quantity' => 100])
        ->assertCreated()
        ->assertJsonPath('data.quantity', 100)
        ->assertJsonPath('data.dkp_charged', null)
        ->json('data.id');
    $this->deleteJson("{$url}/{$id}")->assertOk();
    expect($item->fresh()->quantity)->toBeNull();
    $this->assertDatabaseCount('guild_dkp_ledger_entries', 1);
});
