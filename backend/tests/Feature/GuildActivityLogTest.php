<?php

use App\GuildActivityLog;
use Domains\Access\Enums\PermissionScope;
use Domains\Access\Models\Permission;
use Domains\Access\Models\PermissionGroup;
use Domains\Character\Models\Character;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Guild\Actions\CreateGuildInvitationAction;
use Domains\Guild\Models\Guild;
use Domains\Guild\Models\GuildMember;
use Domains\GuildBank\Models\GuildBankItem;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

use function Pest\Laravel\actingAs;

uses(RefreshDatabase::class);

/** @return array{user:User,guild:Guild,character:Character} */
function seedGuildActivityContext(string $suffix = 'a'): array
{
    $user = User::factory()->create(['name' => "Actor {$suffix}"]);
    $game = Game::query()->create([
        'name' => "Game {$suffix}",
        'slug' => "game-{$suffix}",
        'is_active' => true,
    ]);
    $localization = Localization::query()->create([
        'game_id' => $game->id,
        'code' => "l{$suffix}",
        'name' => "Localization {$suffix}",
        'is_active' => true,
    ]);
    $server = Server::query()->create([
        'game_id' => $game->id,
        'localization_id' => $localization->id,
        'name' => "Server {$suffix}",
        'slug' => "server-{$suffix}",
        'is_active' => true,
    ]);
    $guild = Guild::query()->create([
        'game_id' => $game->id,
        'localization_id' => $localization->id,
        'server_id' => $server->id,
        'name' => "Guild {$suffix}",
        'slug' => "guild-{$suffix}",
        'owner_id' => $user->id,
        'is_recruiting' => false,
    ]);
    $character = Character::query()->create([
        'user_id' => $user->id,
        'game_id' => $game->id,
        'localization_id' => $localization->id,
        'server_id' => $server->id,
        'name' => "Character {$suffix}",
        'use_profile_avatar' => false,
        'is_main' => true,
    ]);
    GuildMember::query()->create([
        'guild_id' => $guild->id,
        'character_id' => $character->id,
        'joined_at' => now(),
    ]);
    $guild->update(['leader_character_id' => $character->id]);

    return compact('user', 'guild', 'character');
}

it('pages only current guild activity in batches of 50 without counting the history', function () {
    $context = seedGuildActivityContext('page');
    $other = seedGuildActivityContext('other');
    GuildActivityLog::query()->delete();

    $latest = now()->toImmutable();
    GuildActivityLog::factory()
        ->count(55)
        ->forGuild($context['guild'])
        ->sequence(fn ($sequence): array => [
            'description' => "Entry {$sequence->index}",
            'created_at' => $latest->subSeconds($sequence->index),
        ])
        ->create();

    GuildActivityLog::factory()
        ->forGuild($other['guild'])
        ->create(['description' => 'Other guild']);

    DB::enableQueryLog();

    actingAs($context['user'])
        ->getJson("/api/v1/guilds/{$context['guild']->id}/activity")
        ->assertSuccessful()
        ->assertJsonCount(50, 'data')
        ->assertJsonPath('data.0.description', 'Entry 0')
        ->assertJsonPath('data.49.description', 'Entry 49')
        ->assertJsonPath('meta.current_page', 1)
        ->assertJsonPath('meta.per_page', 50)
        ->assertJsonPath('meta.has_more_pages', true)
        ->assertJsonMissingPath('meta.total')
        ->assertJsonMissingPath('meta.last_page');

    actingAs($context['user'])
        ->getJson("/api/v1/guilds/{$context['guild']->id}/activity?page=2")
        ->assertSuccessful()
        ->assertJsonCount(5, 'data')
        ->assertJsonPath('data.0.description', 'Entry 50')
        ->assertJsonPath('data.4.description', 'Entry 54')
        ->assertJsonPath('meta.current_page', 2)
        ->assertJsonPath('meta.has_more_pages', false);

    $queries = collect(DB::getQueryLog())->pluck('query')
        ->filter(fn (string $query): bool => str_contains($query, 'guild_activity_logs'));
    DB::disableQueryLog();

    expect($queries)->toHaveCount(2);
    foreach ($queries as $query) {
        expect($query)->not->toMatch('/\bcount\s*\(/i');
    }
});

it('does not offer another page for exactly 50 filtered entries or for an empty history', function () {
    $context = seedGuildActivityContext('boundary');
    GuildActivityLog::factory()->count(50)->forGuild($context['guild'])->create([
        'category' => GuildActivityLog::CATEGORY_STORAGE,
        'created_at' => now()->startOfMinute(),
    ]);
    GuildActivityLog::factory()->forGuild($context['guild'])->create([
        'category' => GuildActivityLog::CATEGORY_AUCTION,
    ]);

    $path = "/api/v1/guilds/{$context['guild']->id}/activity";
    actingAs($context['user'])
        ->getJson($path.'?category=storage')
        ->assertSuccessful()
        ->assertJsonCount(50, 'data')
        ->assertJsonPath('meta.has_more_pages', false);

    $this->getJson($path.'?search=absent-record')
        ->assertSuccessful()
        ->assertJsonCount(0, 'data')
        ->assertJsonPath('meta.has_more_pages', false);
    $this->getJson($path.'?page=0')->assertUnprocessable()->assertJsonValidationErrors('page');
});

it('filters activity by inclusive date range category actor and search', function () {
    $context = seedGuildActivityContext('filters');
    GuildActivityLog::query()->delete();

    GuildActivityLog::factory()->forGuild($context['guild'])->create([
        'actor_user_id' => $context['user']->id,
        'actor_name' => $context['user']->name,
        'category' => GuildActivityLog::CATEGORY_AUCTION,
        'action' => 'auction.bid_placed',
        'description' => 'Ставка на Меч рассвета',
        'subject_name' => 'Меч рассвета',
        'created_at' => now()->setDate(2026, 8, 2)->setTime(12, 0),
    ]);
    GuildActivityLog::factory()->forGuild($context['guild'])->create([
        'category' => GuildActivityLog::CATEGORY_STORAGE,
        'action' => 'storage.item_created',
        'description' => 'Другой предмет',
        'created_at' => now()->setDate(2026, 7, 1)->setTime(12, 0),
    ]);

    actingAs($context['user'])
        ->getJson(
            "/api/v1/guilds/{$context['guild']->id}/activity"
            .'?created_from=2026-08-02'
            .'&created_to=2026-08-02'
            .'&category=auction'
            .'&actor_name=Actor'
            .'&search='.urlencode('Меч'),
        )
        ->assertSuccessful()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.action', 'auction.bid_placed');
});

it('records only guild fields whose values actually changed', function () {
    $context = seedGuildActivityContext('update');
    $permissionGroup = PermissionGroup::query()->create([
        'scope' => PermissionScope::Guild,
        'name' => 'Guild settings',
        'slug' => 'guild-settings',
    ]);
    foreach (['redaktirovanie-dannyx-gildii', 'izmeniat-tegi-gildii'] as $slug) {
        Permission::query()->create([
            'scope' => PermissionScope::Guild,
            'permission_group_id' => $permissionGroup->id,
            'name' => $slug,
            'slug' => $slug,
        ]);
    }
    GuildActivityLog::query()->delete();

    $payload = [
        'name' => 'Renamed guild',
        'dkp_enabled' => false,
        'leader_character_id' => $context['character']->id,
        'tag_ids' => [],
    ];

    actingAs($context['user'])
        ->patchJson("/api/v1/guilds/{$context['guild']->id}", $payload)
        ->assertSuccessful();

    $log = GuildActivityLog::query()->sole();

    expect($log->description)->toBe('Изменена информация о гильдии: название.')
        ->and($log->metadata['changed_fields'])->toBe(['name']);

    actingAs($context['user'])
        ->patchJson("/api/v1/guilds/{$context['guild']->id}", $payload)
        ->assertSuccessful();

    expect(GuildActivityLog::query()->count())->toBe(1);
});

it('records storage mutations with the authenticated actor', function () {
    $context = seedGuildActivityContext('observer');
    GuildActivityLog::query()->delete();

    actingAs($context['user']);

    GuildBankItem::query()->create([
        'guild_id' => $context['guild']->id,
        'name' => 'Observer sword',
        'quantity' => 3,
    ]);

    $log = GuildActivityLog::query()->sole();

    expect($log->category)->toBe(GuildActivityLog::CATEGORY_STORAGE)
        ->and($log->action)->toBe('storage.item.created')
        ->and($log->actor_user_id)->toBe($context['user']->id)
        ->and($log->subject_name)->toBe('Observer sword');
});

it('records who invited a character only when the recipient accepts', function (string $scenario) {
    ['user' => $officer, 'guild' => $guild, 'character' => $leader] = seedGuildActivityContext('invite');
    $world = $leader->only(['game_id', 'localization_id', 'server_id']);
    $recipient = User::factory()->create();
    $target = Character::create($world + ['name' => 'Искра', 'user_id' => $recipient->id]);
    $inviter = Character::create($world + ['name' => 'Север', 'user_id' => $officer->id]);
    $guild->members()->create(['character_id' => $inviter->id]);
    $invitation = app(CreateGuildInvitationAction::class)($guild, $target->id, $inviter->id);

    $accept = "/api/v1/guilds/{$guild->id}/applications/{$invitation->id}/accept-invitation";
    $history = "/api/v1/guilds/{$guild->id}/activity?category=members&action=member.joined&search=".urlencode($target->name);
    actingAs($officer)->postJson($accept)->assertNotFound();
    $this->getJson($history)->assertOk()->assertJsonCount(0, 'data');

    if ($scenario === 'legacy') {
        $invitation->update(['invited_by_character_name' => null]);
    } elseif ($scenario === 'renamed') {
        $inviter->update(['name' => 'Новое имя']);
    } else {
        $inviter->delete();
    }

    actingAs($recipient)->postJson($accept)->assertOk();
    $this->postJson($accept)->assertNotFound();
    $this->getJson($history)->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.subject.name', $target->name)
        ->assertJsonPath('data.0.actor.id', $recipient->id)
        ->assertJsonPath('data.0.description', 'Персонаж «Искра» вступил в гильдию по приглашению.')
        ->assertJsonPath('data.0.metadata.invited_by_character_id', $scenario === 'deleted' ? null : $inviter->id)
        ->assertJsonPath('data.0.metadata.invited_by_character_name', 'Север');
})->with(['legacy', 'renamed', 'deleted']);

function restoreHistoricalGuildInviters(): void
{
    $migration = require database_path('migrations/2026_12_08_145314_backfill_guild_invitation_activity_logs.php');
    $migration->up();
}

it('restores each historical admission from its own invitation, including after leaving and rejoining', function () {
    ['user' => $officer, 'guild' => $guild, 'character' => $leader] = seedGuildActivityContext('history');
    $recipient = User::factory()->create();
    $world = $leader->only(['game_id', 'localization_id', 'server_id']);
    $target = Character::create($world + ['user_id' => $recipient->id, 'name' => 'Искра']);
    $otherInviter = Character::create($world + ['user_id' => $officer->id, 'name' => 'Север']);
    $start = now()->subDays(3)->startOfMinute();
    $joins = [];

    foreach ([$leader, $otherInviter] as $index => $inviter) {
        $this->travelTo($start->copy()->addDays($index));
        $invitation = app(CreateGuildInvitationAction::class)($guild, $target->id, $inviter->id);
        $this->travel(1)->minutes();
        $this->actingAs($recipient)->postJson("/api/v1/guilds/{$guild->id}/applications/{$invitation->id}/accept-invitation")
            ->assertOk();
        $join = GuildActivityLog::where('subject_id', $target->guildMember()->value('id'))->where('action', 'member.joined')->sole();
        $join->update(['description' => 'В гильдию вступил персонаж «Искра».', 'metadata' => ['existing' => $index]]);
        $joins[] = $join;
        if ($index === 0) {
            $invitation->update(['invited_by_character_name' => null, 'reviewed_at' => now()->addSecond()]);
            $target->guildMember()->firstOrFail()->delete();
        }
    }

    $otherInviter->delete();
    restoreHistoricalGuildInviters();
    restoreHistoricalGuildInviters();
    $history = $this->getJson("/api/v1/guilds/{$guild->id}/activity?action=member.joined&search=".urlencode('Искра'));
    $history->assertOk()->assertJsonCount(2, 'data')
        ->assertJsonPath('data.0.id', $joins[1]->id)
        ->assertJsonPath('data.0.metadata.invited_by_character_name', 'Север')
        ->assertJsonPath('data.0.metadata.existing', 1)
        ->assertJsonPath('data.1.id', $joins[0]->id)
        ->assertJsonPath('data.1.metadata.invited_by_character_name', $leader->name)
        ->assertJsonPath('data.1.metadata.invited_by_character_id', $leader->id)
        ->assertJsonPath('data.1.actor.id', $recipient->id)
        ->assertJsonPath('data.1.metadata.existing', 0);
    expect($joins[0]->fresh()->created_at->eq($joins[0]->created_at))->toBeTrue();
});

it('skips historical attributions without a unique accepted invitation and preserves existing names', function (string $scenario) {
    $this->freezeSecond();
    ['user' => $recipient, 'guild' => $guild, 'character' => $target] = seedGuildActivityContext('skip');
    $other = seedGuildActivityContext('elsewhere');
    $join = GuildActivityLog::where('guild_id', $guild->id)->where('action', 'member.joined')->sole();
    $join->update(['actor_user_id' => $recipient->id]);
    $approval = [
        'character_id' => $target->id,
        'reviewed_by' => $recipient->id,
        'reviewed_at' => now(),
        'status' => 'approved',
        'form_data' => [],
    ];
    $invitation = $guild->applications()->create($approval + ['invited_by_character_name' => 'Север']);
    match ($scenario) {
        'competing application' => $guild->applications()->create($approval),
        'two join entries' => $join->replicate()->save(),
        'different guild' => $invitation->update(['guild_id' => $other['guild']->id]),
        'different membership' => $join->update(['subject_id' => $other['character']->guildMember->id]),
        'different reviewer' => $invitation->update(['reviewed_by' => $other['user']->id]),
        'different admission' => $invitation->update(['reviewed_at' => now()->addDay()]),
        'not accepted' => $invitation->update(['status' => 'revoked']),
        'missing sender' => $invitation->update(['invited_by_character_name' => null]),
        'existing attribution' => $join->update(['metadata' => ['invited_by_character_name' => 'Первый ник']]),
    };
    $original = $join->fresh()->getAttributes();
    restoreHistoricalGuildInviters();
    expect($join->fresh()->getAttributes())->toBe($original);
})->with([
    'competing application', 'two join entries', 'different guild', 'different membership', 'different reviewer',
    'different admission', 'not accepted', 'missing sender', 'existing attribution',
]);

it('restores a historical shadow membership change only for the confirmed invitation', function (string $source) {
    $this->freezeSecond();
    ['user' => $user, 'guild' => $guild, 'character' => $target] = seedGuildActivityContext('shadow');
    $shadow = Character::create($target->only(['game_id', 'localization_id', 'server_id', 'name']));
    $guild->applications()->create([
        'character_id' => $target->id, 'shadow_character_id' => $shadow->id,
        'reviewed_by' => $user->id, 'reviewed_at' => now(), 'status' => 'approved',
        'form_data' => [], 'invited_by_character_name' => 'Север',
    ]);
    DB::table('guild_shadow_claims')->insert([
        'guild_id' => $guild->id, 'character_id' => $shadow->id, 'target_character_id' => $target->id,
        'user_id' => $user->id, 'source' => $source, 'claimed_at' => now(),
    ]);
    $entry = GuildActivityLog::factory()->forGuild($guild)->create([
        'category' => 'members', 'action' => 'member.role_changed', 'actor_user_id' => $user->id,
        'subject_type' => GuildMember::class, 'subject_id' => $target->guildMember->id, 'subject_name' => $target->name,
        'old_values' => ['character_id' => $shadow->id], 'new_values' => ['character_id' => $target->id],
        'metadata' => ['changed_fields' => ['character_id', 'guild_role_id']],
    ]);

    restoreHistoricalGuildInviters();
    $entry->refresh();
    expect($entry->metadata['changed_fields'])->toBe(['character_id', 'guild_role_id'])
        ->and($entry->new_values)->toBe(['character_id' => $target->id]);
    if ($source === 'invitation') {
        expect($entry->action)->toBe('member.joined')
            ->and($entry->metadata['invited_by_character_name'])->toBe('Север');
    } else {
        expect($entry->action)->toBe('member.role_changed')
            ->and($entry->metadata)->not->toHaveKey('invited_by_character_name');
    }
})->with(['invitation', 'link']);

it('authenticates and audits roulette actions through the internal channel', function () {
    $context = seedGuildActivityContext('roulette');
    GuildActivityLog::query()->delete();
    config()->set('services.socket_server.internal_token', 'test-internal-token');

    $token = actingAs($context['user'])
        ->postJson("/api/v1/guilds/{$context['guild']->id}/roulette/socket-token")
        ->assertSuccessful()
        ->json('data.token');

    $authentication = $this->postJson('/api/v1/guild-roulette/socket-auth', [
        'token' => $token,
    ])->assertSuccessful();

    $authentication
        ->assertJsonPath('data.guild_id', $context['guild']->id)
        ->assertJsonPath('data.user_id', $context['user']->id)
        ->assertJsonPath('data.character_ids.0', $context['character']->id);

    $this->withHeader('X-Socket-Internal-Token', 'test-internal-token')
        ->postJson('/api/v1/guild-roulette/audit', [
            'guild_id' => $context['guild']->id,
            'user_id' => $context['user']->id,
            'action' => 'roulette.spin_started',
            'metadata' => ['entries_count' => 4],
        ])
        ->assertSuccessful();

    $log = GuildActivityLog::query()->sole();

    expect($log->category)->toBe(GuildActivityLog::CATEGORY_ROULETTE)
        ->and($log->action)->toBe('roulette.spin_started')
        ->and($log->metadata)->toBe(['entries_count' => 4]);
});

it('forbids non-members from reading a guild history', function () {
    $context = seedGuildActivityContext('member');
    $outsider = User::factory()->create();

    actingAs($outsider)
        ->getJson("/api/v1/guilds/{$context['guild']->id}/activity")
        ->assertNotFound();
});
