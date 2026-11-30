<?php

use App\Actions\Server\MergeServersAction;
use App\Actions\Server\ResumeServerMergeAction;
use Domains\Access\Models\PermissionGroup;
use Domains\Character\Models\Character;
use Domains\ConstantParty\Models\ConstantParty;
use Domains\Game\Jobs\ProcessServerMerge;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Game\Models\ServerMerge;
use Domains\Guild\Models\Guild;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Queue\Events\JobProcessed;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Validation\ValidationException;

uses(RefreshDatabase::class);

function seedServerMergeContext(): array
{
    $user = User::factory()->create();
    $game = Game::query()->create([
        'name' => 'Merge Game',
        'slug' => 'merge-game',
        'is_active' => true,
    ]);
    $localization = Localization::query()->create([
        'game_id' => $game->id,
        'code' => 'en',
        'name' => 'English',
        'is_active' => true,
    ]);
    $target = Server::query()->create([
        'game_id' => $game->id,
        'localization_id' => $localization->id,
        'name' => 'Target',
        'slug' => 'target',
        'is_active' => true,
    ]);
    $source = Server::query()->create([
        'game_id' => $game->id,
        'localization_id' => $localization->id,
        'name' => 'Source',
        'slug' => 'source',
        'is_active' => true,
    ]);

    return compact('user', 'game', 'localization', 'target', 'source');
}

it('moves large server data in chunks and finalizes server groups', function () {
    config()->set('server_merge.chunk_size', 2);
    $ctx = seedServerMergeContext();

    $characters = collect(range(1, 5))->map(fn (int $number): Character => Character::query()->create([
        'user_id' => $ctx['user']->id,
        'game_id' => $ctx['game']->id,
        'localization_id' => $ctx['localization']->id,
        'server_id' => $ctx['source']->id,
        'name' => "Character {$number}",
    ]));

    collect(range(1, 3))->each(fn (int $number) => Guild::query()->create([
        'game_id' => $ctx['game']->id,
        'localization_id' => $ctx['localization']->id,
        'server_id' => $ctx['source']->id,
        'name' => "Guild {$number}",
        'slug' => "guild-{$number}",
        'owner_id' => $ctx['user']->id,
    ]));

    ConstantParty::query()->create([
        'leader_character_id' => $characters->first()->id,
        'game_id' => $ctx['game']->id,
        'localization_id' => $ctx['localization']->id,
        'server_id' => $ctx['source']->id,
        'created_by_user_id' => $ctx['user']->id,
        'name' => 'Static Party',
    ]);

    $groupId = DB::table('server_groups')->insertGetId([
        'game_id' => $ctx['game']->id,
        'localization_id' => $ctx['localization']->id,
        'name' => 'Group',
        'slug' => 'group',
        'is_active' => true,
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    DB::table('server_group_server')->insert([
        'server_group_id' => $groupId,
        'server_id' => $ctx['source']->id,
    ]);

    $merge = app(MergeServersAction::class)(
        $ctx['game'],
        $ctx['localization'],
        $ctx['target']->id,
        [$ctx['source']->id],
        $ctx['user']->id,
    )->fresh();

    expect($merge->status)->toBe(ServerMerge::STATUS_COMPLETED)
        ->and($merge->processed_records)->toBe($merge->total_records)
        ->and(Character::query()->where('server_id', $ctx['source']->id)->exists())->toBeFalse()
        ->and(Guild::query()->where('server_id', $ctx['source']->id)->exists())->toBeFalse()
        ->and(ConstantParty::query()->where('server_id', $ctx['source']->id)->exists())->toBeFalse()
        ->and(DB::table('server_group_server')
            ->where('server_group_id', $groupId)
            ->where('server_id', $ctx['source']->id)
            ->exists())->toBeFalse()
        ->and(DB::table('server_group_server')
            ->where('server_group_id', $groupId)
            ->where('server_id', $ctx['target']->id)
            ->exists())->toBeTrue()
        ->and($ctx['source']->fresh()->merged_into_server_id)->toBe($ctx['target']->id)
        ->and($ctx['source']->fresh()->is_merging)->toBeFalse()
        ->and($ctx['target']->fresh()->is_merging)->toBeFalse();
});

it('continues from committed chunks after a failed merge is resumed', function () {
    config()->set('queue.default', 'database');
    config()->set('server_merge.chunk_size', 2);
    Queue::fake();

    $ctx = seedServerMergeContext();

    collect(range(1, 5))->each(fn (int $number) => Character::query()->create([
        'user_id' => $ctx['user']->id,
        'game_id' => $ctx['game']->id,
        'localization_id' => $ctx['localization']->id,
        'server_id' => $ctx['source']->id,
        'name' => "Character {$number}",
    ]));

    $merge = app(MergeServersAction::class)(
        $ctx['game'],
        $ctx['localization'],
        $ctx['target']->id,
        [$ctx['source']->id],
        $ctx['user']->id,
    );

    (new ProcessServerMerge($merge->id))->handle();

    expect(Character::query()->where('server_id', $ctx['target']->id)->count())->toBe(2);

    (new ProcessServerMerge($merge->id))->failed(new RuntimeException('Temporary database error'));
    $failedMerge = $merge->fresh();

    expect($failedMerge->status)->toBe(ServerMerge::STATUS_FAILED)
        ->and($ctx['source']->fresh()->is_merging)->toBeTrue();

    expect(fn () => Character::query()->create([
        'user_id' => $ctx['user']->id,
        'game_id' => $ctx['game']->id,
        'localization_id' => $ctx['localization']->id,
        'server_id' => $ctx['source']->id,
        'name' => 'Blocked Character',
    ]))->toThrow(ValidationException::class);

    app(ResumeServerMergeAction::class)($failedMerge);

    for ($step = 0; $step < 10; $step++) {
        $merge->refresh();

        if ($merge->status === ServerMerge::STATUS_COMPLETED) {
            break;
        }

        (new ProcessServerMerge($merge->id))->handle();
    }

    $merge->refresh();

    expect($merge->status)->toBe(ServerMerge::STATUS_COMPLETED)
        ->and(Character::query()->where('server_id', $ctx['target']->id)->count())->toBe(5)
        ->and(Character::query()->where('server_id', $ctx['source']->id)->exists())->toBeFalse()
        ->and($ctx['source']->fresh()->merged_into_server_id)->toBe($ctx['target']->id);
});

describe('server merge API', function () {
    beforeEach(function () {
        $ctx = seedServerMergeContext();
        $this->game = $ctx['game'];
        $this->loc = $ctx['localization'];
        $this->first = $ctx['source'];
        $this->second = $ctx['target'];
        $this->admin = $ctx['user'];
        $permissions = PermissionGroup::create(['name' => 'Servers']);
        foreach (['admnistrirovanie', 'obieediniat-servera', 'dobaliat-server'] as $slug) {
            $permission = $permissions->permissions()->create(['name' => $slug, 'slug' => $slug]);
            $this->admin->directPermissions()->attach($permission);
        }
        $this->actingAs($this->admin);
        $this->url = "http://admin.gg-hub.local/api/v1/games/{$this->game->id}/localizations/{$this->loc->id}/servers/merge";
        $this->payload = [
            'source_server_ids' => [$this->first->id, $this->second->id],
            'new_server' => ['name' => 'Новый мир', 'slug' => 'new-world'],
        ];
    });

    it('creates one destination and moves both sources in queued batches', function () {
        config()->set('queue.default', 'database');
        config()->set('server_merge.chunk_size', 1);
        $other = $this->loc->servers()->create([
            'game_id' => $this->game->id,
            'name' => 'Third',
            'slug' => 'third',
        ]);
        $characters = collect([$this->first, $this->second, $other])->map(fn (Server $server) => Character::create([
            'user_id' => $this->admin->id,
            'game_id' => $this->game->id,
            'localization_id' => $this->loc->id,
            'server_id' => $server->id,
            'name' => "Player {$server->slug}",
        ]));
        $guild = Guild::create([
            'game_id' => $this->game->id,
            'localization_id' => $this->loc->id,
            'server_id' => $this->first->id,
            'name' => 'Archived guild',
            'slug' => 'archived',
            'owner_id' => $this->admin->id,
        ]);
        $party = ConstantParty::create([
            'leader_character_id' => $characters[1]->id,
            'game_id' => $this->game->id,
            'localization_id' => $this->loc->id,
            'server_id' => $this->second->id,
            'created_by_user_id' => $this->admin->id,
            'name' => 'Archived party',
        ]);
        $guild->delete();
        $party->delete();
        $group = DB::table('server_groups')->insertGetId([
            'game_id' => $this->game->id,
            'localization_id' => $this->loc->id,
            'name' => 'Group',
            'slug' => 'group',
        ]);
        foreach ([$this->first, $this->second, $other] as $server) {
            DB::table('server_group_server')->insert(['server_group_id' => $group, 'server_id' => $server->id]);
        }

        $response = $this->postJson($this->url, $this->payload)->assertAccepted()
            ->assertJsonPath('data.status', ServerMerge::STATUS_PENDING)
            ->assertJsonPath('data.source_server_ids', $this->payload['source_server_ids']);
        $target = Server::findOrFail($response->json('data.target_server_id'));
        expect($target->name)->toBe('Новый мир')
            ->and($target->slug)->toBe('new-world')
            ->and($target->localization_id)->toBe($this->loc->id)
            ->and($target->is_merging)->toBeTrue()
            ->and($this->first->fresh()->is_active)->toBeFalse();
        $this->postJson($this->url, ['new_server' => ['name' => 'Retry', 'slug' => 'retry']] + $this->payload)
            ->assertUnprocessable();
        $this->assertDatabaseMissing('servers', ['slug' => 'retry']);

        $progress = [0];
        Queue::after(function (JobProcessed $event) use (&$progress, $response) {
            if ($event->job->resolveName() === ProcessServerMerge::class) {
                $progress[] = ServerMerge::findOrFail($response->json('data.id'))->processed_records;
            }
        });
        $this->artisan('queue:work', [
            'connection' => 'database',
            '--stop-when-empty' => true,
            '--sleep' => 0,
            '--max-jobs' => 30,
        ])->assertSuccessful();

        expect(end($progress))->toBe(6);
        foreach (array_slice($progress, 1) as $index => $processed) {
            expect($processed - $progress[$index])->toBeBetween(0, 1);
        }
        $this->getJson('http://admin.gg-hub.local/api/v1/server-merges/'.$response->json('data.id'))
            ->assertOk()
            ->assertJsonPath('data.status', ServerMerge::STATUS_COMPLETED)
            ->assertJsonPath('data.total_records', 6)
            ->assertJsonPath('data.processed_records', 6)
            ->assertJsonPath('data.progress.server_groups.processed', 2);
        foreach ([$this->first, $this->second] as $index => $source) {
            expect($source->fresh()->merged_into_server_id)->toBe($target->id)
                ->and($source->fresh()->is_active)->toBeFalse()
                ->and($source->fresh()->is_merging)->toBeFalse()
                ->and($characters[$index]->fresh()->server_id)->toBe($target->id);
        }
        expect($target->fresh()->is_merging)->toBeFalse()
            ->and($target->fresh()->is_active)->toBeTrue()
            ->and($guild->fresh()->server_id)->toBe($target->id)
            ->and($guild->fresh()->trashed())->toBeTrue()
            ->and($party->fresh()->server_id)->toBe($target->id)
            ->and($party->fresh()->trashed())->toBeTrue()
            ->and($characters[2]->fresh()->server_id)->toBe($other->id)
            ->and(DB::table('server_group_server')->where('server_group_id', $group)->orderBy('server_id')
                ->pluck('server_id')->all())->toBe([$other->id, $target->id]);
    });

    it('can resume the same merge after its first job cannot be enqueued', function () {
        config()->set('queue.default', 'unavailable-for-test');
        $failed = $this->postJson($this->url, $this->payload)->assertAccepted()
            ->assertJsonPath('data.status', ServerMerge::STATUS_FAILED)
            ->assertJsonPath('data.can_resume', true)
            ->json('data');
        $resumeUrl = 'http://admin.gg-hub.local/api/v1/server-merges/'.$failed['id'].'/resume';
        $this->postJson($resumeUrl)->assertOk()
            ->assertJsonPath('data.status', ServerMerge::STATUS_FAILED)
            ->assertJsonPath('data.can_resume', true);
        expect($this->first->fresh()->is_merging)->toBeTrue()
            ->and($this->second->fresh()->merged_into_server_id)->toBeNull();

        config()->set('queue.default', 'sync');
        $this->postJson($resumeUrl)->assertOk()
            ->assertJsonPath('data.id', $failed['id'])
            ->assertJsonPath('data.target_server_id', $failed['target_server_id'])
            ->assertJsonPath('data.status', ServerMerge::STATUS_COMPLETED)
            ->assertJsonPath('data.error_message', null)
            ->assertJsonPath('data.can_resume', false);
        $this->assertDatabaseCount('servers', 3);
        $this->assertDatabaseCount('server_merges', 1);
        expect($this->first->fresh()->merged_into_server_id)->toBe($failed['target_server_id'])
            ->and($this->second->fresh()->merged_into_server_id)->toBe($failed['target_server_id']);
    });

    it('only reserves guild slugs for active guilds when worlds are combined', function () {
        foreach ([$this->first, $this->second] as $server) {
            $guild = Guild::create([
                'game_id' => $this->game->id,
                'localization_id' => $this->loc->id,
                'server_id' => $server->id,
                'name' => 'Raiders',
                'slug' => 'raiders',
                'owner_id' => $this->admin->id,
            ]);
        }
        $this->postJson($this->url, $this->payload)->assertUnprocessable();
        $this->assertDatabaseMissing('servers', ['slug' => 'new-world']);
        $guild->delete();
        $this->postJson($this->url, $this->payload)->assertAccepted()
            ->assertJsonPath('data.status', ServerMerge::STATUS_COMPLETED);
    });

    it('rejects invalid destinations and sources before making any changes', function () {
        $foreignLoc = $this->game->localizations()->create(['code' => 'ru', 'name' => 'Russian']);
        $foreignServer = $foreignLoc->servers()->create([
            'game_id' => $this->game->id, 'name' => 'Other', 'slug' => 'other',
        ]);

        foreach ([
            ['target_server_id' => $this->first->id],
            ['new_server' => ['slug' => 'no-name']],
            ['new_server' => ['name' => 'No slug']],
            ['new_server' => ['name' => 'Same slug', 'slug' => $this->second->slug]],
            ['source_server_ids' => [$this->first->id]],
            ['source_server_ids' => [$this->first->id, $this->first->id]],
            ['source_server_ids' => [$this->first->id, $foreignServer->id]],
            ['source_server_ids' => [$this->first->id, 999999]],
        ] as $invalidFields) {
            $this->postJson($this->url, $invalidFields + $this->payload)->assertUnprocessable();
        }
        foreach ([$this->first, $this->second] as $server) {
            Character::create([
                'user_id' => $this->admin->id,
                'game_id' => $this->game->id,
                'localization_id' => $this->loc->id,
                'server_id' => $server->id,
                'name' => 'Collision',
            ]);
        }
        $this->postJson($this->url, $this->payload)->assertUnprocessable();

        $this->assertDatabaseCount('servers', 3);
        $this->assertDatabaseEmpty('server_merges');
        expect($this->first->fresh()->is_active)->toBeTrue()
            ->and($this->second->fresh()->is_merging)->toBeFalse();
    });

    it('enforces server creation and merge permissions separately', function () {
        $mergeOnly = User::factory()->create();
        $mergeOnly->directPermissions()->attach(
            $this->admin->directPermissions()->where('slug', '!=', 'dobaliat-server')->pluck('permissions.id')
        );
        $this->actingAs($mergeOnly)->postJson($this->url, $this->payload)->assertForbidden();

        $createOnly = User::factory()->create();
        $createOnly->directPermissions()->attach(
            $this->admin->directPermissions()->where('slug', '!=', 'obieediniat-servera')->pluck('permissions.id')
        );
        $this->actingAs($createOnly)->postJson($this->url, $this->payload)->assertForbidden();
        $this->assertDatabaseEmpty('server_merges');
        $this->assertDatabaseCount('servers', 2);

        $this->actingAs($mergeOnly)->postJson($this->url, [
            'target_server_id' => $this->second->id,
            'source_server_ids' => [$this->first->id],
        ])->assertAccepted()->assertJsonPath('data.target_server_id', $this->second->id);
        $this->assertDatabaseCount('servers', 2);
    });
});
