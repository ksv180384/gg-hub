<?php

use Domains\Character\Models\Character;
use Domains\Game\Models\Game;
use Domains\Game\Models\GameClass;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Guild\Actions\SaveShadowGuildMemberAction;
use Domains\Guild\Models\Guild;
use Domains\Tag\Models\Tag;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

uses(RefreshDatabase::class);

beforeEach(function () {
    $this->officer = User::factory()->create();
    $game = Game::create(['name' => 'Game', 'slug' => 'game']);
    $loc = Localization::create(['name' => 'RU', 'code' => 'ru', 'game_id' => $game->id]);
    $world = ['game_id' => $game->id, 'localization_id' => $loc->id];
    $server = Server::create([...$world, 'name' => 'Server', 'slug' => 'server']);
    $world['server_id'] = $server->id;
    $this->leader = Character::create([...$world, 'user_id' => $this->officer->id, 'name' => 'Лидер']);
    $this->guild = Guild::create([
        ...$world,
        'name' => 'Guild',
        'slug' => 'guild',
        'owner_id' => $this->officer->id,
        'leader_character_id' => $this->leader->id,
    ]);
    $this->member = $this->guild->members()->create(['character_id' => $this->leader->id]);
    $this->class = GameClass::create(['game_id' => $game->id, 'name' => 'Mage', 'name_ru' => 'Маг', 'slug' => 'mage']);
    $this->path = "/api/v1/guilds/{$this->guild->id}/roster-import";
    $this->actingAs($this->officer);
});

it('previews each Excel row, checks choices and applies successful rows exactly once', function () {
    $rows = [
        ['line' => 2, 'name' => 'Лиса', 'classes' => 'маг'],
        ['line' => 3, 'name' => 'лидер'],
        ['line' => 4, 'name' => 'Ворон', 'classes' => 'Unknown'],
        ['line' => 5, 'name' => 'Птица', 'member_id' => '500'],
        ['line' => 6, 'name' => 'Лиса'],
    ];
    $preview = $this->postJson("$this->path/preview", ['rows' => $rows])->assertOk();
    expect(array_column($preview->json('rows'), 'status'))->toBe(['duplicate', 'match', 'error', 'error', 'duplicate']);
    expect($this->guild->members()->count())->toBe(1);

    $data = [
        'rows' => $rows,
        'revision' => $preview->json('revision'),
        'operation_id' => $preview->json('operation_id'),
        'choices' => array_map(fn ($r) => [
            'line' => $r['line'],
            'action' => $r['line'] === 2 ? 'create' : 'skip',
        ], $rows),
    ];
    $tampered = $data;
    $tampered['rows'][0]['name'] = 'Подмена';
    $this->postJson("$this->path/apply", $tampered)->assertConflict();
    $invalid = $data;
    $invalid['choices'][2]['action'] = 'create';
    $this->postJson("$this->path/apply", $invalid)->assertUnprocessable();
    expect($this->guild->members()->count())->toBe(1);
    $this->postJson("$this->path/apply", $data)->assertExactJson(['created' => 1, 'skipped' => 4, 'updated' => 0]);
    $this->postJson("$this->path/apply", $data)->assertOk()->assertJsonPath('created', 1);
    $this->postJson("$this->path/apply", $invalid)->assertConflict();
    $fox = Character::where('name', 'Лиса')->sole();
    expect($fox->user_id)->toBeNull()
        ->and($fox->gameClasses->modelKeys())->toBe([$this->class->id])
        ->and($this->guild->members()->count())->toBe(2);
});

it('matches stable membership IDs, protects owned profiles and rejects stale previews', function () {
    $rows = [['line' => 2, 'name' => 'Renamed', 'member_id' => (string) $this->member->id, 'classes' => 'Mage']];
    $preview = $this->postJson("$this->path/preview", ['rows' => $rows])->assertJsonPath('rows.0.status', 'id');
    $data = [
        'rows' => $rows,
        'revision' => $preview->json('revision'),
        'operation_id' => $preview->json('operation_id'),
        'choices' => [['line' => 2, 'action' => 'update', 'character_id' => $this->leader->id]],
    ];
    $this->postJson("$this->path/apply", $data)->assertOk()->assertJsonPath('skipped', 1);
    expect($this->leader->fresh()->name)->toBe('Лидер')
        ->and($this->leader->gameClasses()->count())->toBe(0);
    $preview = $this->postJson("$this->path/preview", ['rows' => $rows])->assertOk();
    $data['operation_id'] = $preview->json('operation_id');
    $this->leader->update(['name' => 'Другой']);
    $this->postJson("$this->path/apply", $data)->assertConflict();
});

it('updates the chosen shadow by ID and rejects another guild member ID or private tag', function () {
    $save = app(SaveShadowGuildMemberAction::class);
    $fox = $save($this->guild, ['name' => 'Лиса']);
    $otherFox = $save($this->guild, ['name' => 'Лиса', 'allow_duplicate' => true]);
    $anotherGuild = $this->guild->replicate();
    $anotherGuild->slug = 'other';
    $anotherGuild->save();
    $otherMember = $save($anotherGuild, ['name' => 'Ворон'])->guildMember;
    $tag = Tag::create(['name' => 'Состав', 'used_by_guild_id' => $this->guild->id]);
    Tag::create(['name' => 'Чужой', 'used_by_guild_id' => $anotherGuild->id]);
    Tag::create(['name' => 'Личный', 'used_by_user_id' => $this->officer->id]);

    $rows = [
        ['line' => 2, 'member_id' => (string) $fox->guildMember->id, 'name' => 'Лиса II', 'guild_tags' => 'Состав'],
        ['line' => 3, 'name' => 'Лиса', 'member_id' => (string) $otherMember->id],
        ['line' => 4, 'name' => 'Лиса', 'guild_tags' => 'Чужой'],
        ['line' => 5, 'name' => 'Лиса', 'guild_tags' => 'Личный'],
        ['line' => 6, 'name' => 'Лиса'],
    ];
    $preview = $this->postJson("$this->path/preview", ['rows' => $rows])->assertOk();
    expect(array_column($preview->json('rows'), 'status'))->toBe(['id', 'error', 'error', 'error', 'duplicate']);
    $this->postJson("$this->path/apply", [
        'rows' => $rows,
        'revision' => $preview->json('revision'),
        'operation_id' => $preview->json('operation_id'),
        'choices' => [
            ['line' => 2, 'action' => 'update', 'character_id' => $fox->id],
            ['line' => 3, 'action' => 'skip'],
            ['line' => 4, 'action' => 'skip'],
            ['line' => 5, 'action' => 'skip'],
            ['line' => 6, 'action' => 'skip'],
        ],
    ])->assertOk()->assertJsonPath('updated', 1);
    expect($fox->fresh()->name)->toBe('Лиса II')
        ->and($fox->characterGuildTags->modelKeys())->toBe([$tag->id])
        ->and($otherFox->fresh()->name)->toBe('Лиса');
});

it('previews 500 spreadsheet rows against 1200 members with a bounded number of queries', function () {
    $scope = $this->leader->only('game_id', 'localization_id', 'server_id');
    foreach (array_chunk(range(1, 1200), 100) as $chunk) {
        Character::insert(array_map(fn ($n) => [
            ...$scope, 'shadow_guild_id' => $this->guild->id, 'name' => 'Участник '.$n,
        ], $chunk));
    }
    $ids = Character::whereNull('user_id')->pluck('id');
    foreach ($ids->chunk(100) as $chunk) {
        DB::table('guild_members')->insert($chunk->map(fn ($id) => [
            'guild_id' => $this->guild->id, 'character_id' => $id,
        ])->values()->all());
    }
    $rows = array_map(fn ($n) => ['line' => $n + 1, 'name' => 'участник '.$n, 'classes' => 'маг'], range(1, 500));
    DB::enableQueryLog();
    DB::flushQueryLog();
    $result = $this->postJson("$this->path/preview", ['rows' => $rows])->assertOk();
    $count = count(DB::getQueryLog());
    DB::disableQueryLog();
    expect($result->json('rows'))->toHaveCount(500)
        ->and($result->json('rows.499.status'))->toBe('match')
        ->and($count)->toBeLessThan(25);
});

it('rejects import after a guild leader is banned even with a valid preview', function () {
    $rows = [['line' => 2, 'name' => 'Лиса']];
    $preview = $this->postJson("$this->path/preview", ['rows' => $rows])->assertOk();
    $this->officer->forceFill(['banned_at' => now()])->save();
    $this->postJson("$this->path/preview", ['rows' => $rows])->assertForbidden();
    $this->postJson("$this->path/apply", [
        'rows' => $rows,
        'operation_id' => $preview->json('operation_id'),
        'revision' => $preview->json('revision'),
        'choices' => [['line' => 2, 'action' => 'create']],
    ])->assertForbidden();
    expect($this->guild->members()->count())->toBe(1);
});

it('requires membership and roster management permission on preview and apply', function () {
    $guest = User::factory()->create();
    $this->actingAs($guest);
    foreach (['preview', 'apply'] as $action) {
        $this->postJson("$this->path/$action", [])->assertNotFound();
    }
    $member = $this->leader->replicate(['owned_name']);
    $member->name = 'Гость';
    $member->user_id = $guest->id;
    $member->save();
    $this->guild->members()->create(['character_id' => $member->id]);
    foreach (['preview', 'apply'] as $action) {
        $this->postJson("$this->path/$action", [])->assertForbidden();
    }
});
