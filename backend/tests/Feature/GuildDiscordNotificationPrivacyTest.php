<?php

use Domains\Access\Enums\PermissionScope;
use Domains\Access\Models\PermissionGroup;
use Domains\Character\Models\Character;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Guild\Actions\ApproveGuildApplicationAction;
use Domains\Guild\Actions\ExcludeGuildMemberAction;
use Domains\Guild\Actions\LeaveGuildAction;
use Domains\Guild\Actions\SubmitGuildApplicationAction;
use Domains\Guild\Actions\UpdateGuildMemberRoleAction;
use Domains\Guild\Models\Guild;
use Domains\GuildAuction\Models\GuildAuctionLot;
use Domains\GuildBank\Models\GuildBankItem;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Http;

uses(LazilyRefreshDatabase::class);

beforeEach(function () {
    config([
        'app.frontend_url' => 'https://gg-hub.test',
        'logging.channels.notification-hub.url' => 'https://hub.test',
        'logging.channels.notification-hub.token' => 'test-token',
    ]);
    Http::fake();
    Bus::withoutDispatchingAfterResponses();

    $game = Game::create(['name' => 'Game', 'slug' => 'game']);
    $locale = Localization::create(['game_id' => $game->id, 'code' => 'ru', 'name' => 'Русский']);
    $server = Server::create([
        'game_id' => $game->id,
        'localization_id' => $locale->id,
        'name' => 'Server',
        'slug' => 'server',
    ]);
    $this->serverFields = ['game_id' => $game->id, 'localization_id' => $locale->id, 'server_id' => $server->id];
    $this->owner = User::factory()->create(['name' => 'PrivateOfficer', 'email' => 'officer@example.test']);
    $this->leader = Character::create($this->serverFields + ['user_id' => $this->owner->id, 'name' => 'PrivateCaptain']);
    $this->guild = Guild::create($this->serverFields + [
        'name' => 'Private Guild',
        'slug' => 'guild',
        'owner_id' => $this->owner->id,
        'leader_character_id' => $this->leader->id,
        'dkp_enabled' => true,
        'discord_webhook_url' => 'https://discord.test/api/webhooks/1/test',
        'discord_notify_application_new' => true,
        'discord_notify_member_joined' => true,
        'discord_notify_member_left' => true,
        'discord_notify_role_changed' => true,
        'discord_notify_auction_lot_created' => true,
        'discord_notify_auction_lot_closed' => true,
    ]);
    $this->guild->members()->create(['character_id' => $this->leader->id, 'joined_at' => now()]);
    $this->guildUrl = "https://game.gg-hub.test/guilds/{$this->guild->id}";
});

function assertDiscordHubMessages(Guild $guild, array $messages): void
{
    $bodies = Http::recorded(fn (Request $request) => $request->url() === 'https://hub.test/api/discord')
        ->map(fn (array $exchange): array => $exchange[0]->data())
        ->values()
        ->all();

    expect($bodies)->toBe(array_map(fn (string $message): array => [
        'webhook_url' => $guild->discord_webhook_url,
        'content' => $message,
    ], $messages));
}

it('keeps accounts, characters and free text out of guild membership alerts', function (bool $excluded) {
    $member = User::factory()->create(['name' => 'PrivatePlayer', 'email' => 'member@example.test']);
    $character = Character::create($this->serverFields + ['user_id' => $member->id, 'name' => 'PrivateMage']);
    $privateText = "{$character->name} {$member->email} {$this->guildUrl}/roster/{$character->id}";
    $application = app(SubmitGuildApplicationAction::class)($this->guild, $character->id, [$privateText]);
    app(ApproveGuildApplicationAction::class)($this->owner, $this->guild, $application);
    $role = $this->guild->roles()->create(['name' => 'Офицер '.$member->email, 'slug' => 'officer']);
    app(UpdateGuildMemberRoleAction::class)($this->guild, $character->id, $role->id);
    if ($excluded) {
        app(ExcludeGuildMemberAction::class)($this->owner, $this->guild, $character->id);
    } else {
        app(LeaveGuildAction::class)($member, $this->guild, $character->id);
    }

    $roster = $this->guildUrl.'/roster';
    assertDiscordHubMessages($this->guild, [
        "Новая заявка на вступление в гильдию.\n{$this->guildUrl}/applications/{$application->id}",
        "В гильдию вступил новый участник.\n{$roster}",
        "Участнику гильдии назначена роль «Офицер».\n{$roster}",
        $excluded ? "Участник исключён из гильдии.\n{$roster}" : "Участник покинул гильдию.\n{$roster}",
    ]);
})->with(['voluntary departure' => false, 'excluded by another member' => true]);

it('sends the cleaned item name, lot link and prices without winner identity', function (
    string $itemName,
    ?string $expectedTitle,
    bool $hasWinner,
) {
    $group = PermissionGroup::create(['scope' => PermissionScope::Guild, 'name' => 'Аукцион', 'slug' => 'auction']);
    foreach (['dobavliat-predmety-na-aukcion', 'zakryvat-aukcion'] as $slug) {
        $group->permissions()->create(['scope' => PermissionScope::Guild, 'name' => $slug, 'slug' => $slug]);
    }
    $item = GuildBankItem::create([
        'guild_id' => $this->guild->id,
        'name' => $itemName,
        'quantity' => 1,
    ]);

    $url = "/api/v1/guilds/{$this->guild->id}/auction/lots";
    $lotId = $this->actingAs($this->owner)->postJson($url, [
        'ends_at' => now()->addHour()->toIso8601String(),
        'lots' => [['guild_bank_item_id' => $item->id, 'quantity' => 1, 'start_price' => 15]],
    ])->assertOk()->json('data.0.id');
    if ($hasWinner) {
        GuildAuctionLot::findOrFail($lotId)->update([
            'current_bid_user_id' => $this->owner->id,
            'current_bid_character_id' => $this->leader->id,
            'current_bid_amount' => 25,
        ]);
    }
    $this->postJson("{$url}/{$lotId}/close")->assertOk();

    $lotUrl = "{$this->guildUrl}/auction/lots/{$lotId}";
    $title = $expectedTitle ?? "№{$lotId}";
    $result = $hasWinner ? 'Победившая ставка: 25 ДКП.' : 'Победителя нет.';
    assertDiscordHubMessages($this->guild, [
        "На аукцион выставлен лот {$title}.\nНачальная стоимость: 15 ДКП.\n{$lotUrl}",
        "Лот {$title} закрыт.\n{$result}\n{$lotUrl}",
    ]);
})->with([
    'clean item title without bids' => ['Клинок рассвета', '«Клинок рассвета»', false],
    'winning bid with mixed item title' => ['Клинок PrivateCaptain рассвета officer@example.test', '«Клинок рассвета»', true],
    'only private details' => ['officer@example.test /guilds/1/roster/1', null, false],
]);
