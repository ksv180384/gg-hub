<?php

use App\Actions\Server\MergeServersAction;
use App\GuildActivityLog;
use Domains\Access\Models\GuildRole;
use Domains\Access\Models\Permission;
use Domains\Character\Models\Character;
use Domains\ConstantParty\Models\ConstantParty;
use Domains\Game\Models\Game;
use Domains\Game\Models\GameClass;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Guild\Models\Guild;
use Domains\User\Models\User;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(RefreshDatabase::class);

beforeEach(function () {
    Http::fake();
    $this->officer = User::factory()->create();
    $this->player = User::factory()->create();
    $this->game = Game::create(['name' => 'Игра', 'slug' => 'world']);
    $this->loc = Localization::create(['game_id' => $this->game->id, 'name' => 'RU', 'code' => 'ru']);
    $this->server = Server::create([
        'game_id' => $this->game->id, 'localization_id' => $this->loc->id,
        'name' => 'Север', 'slug' => 'north', 'is_active' => true,
    ]);
    $this->world = ['game_id' => $this->game->id, 'localization_id' => $this->loc->id, 'server_id' => $this->server->id];
    $this->leader = Character::create($this->world + ['user_id' => $this->officer->id, 'name' => 'Лидер']);
    $this->guild = Guild::create($this->world + [
        'name' => 'Гильдия', 'slug' => 'guild', 'owner_id' => $this->officer->id,
        'leader_character_id' => $this->leader->id, 'is_recruiting' => true,
    ]);
    $this->guild->members()->create(['character_id' => $this->leader->id]);
    $groupId = Permission::where('slug', 'manage-shadow-members')->value('permission_group_id');
    Permission::create([
        'permission_group_id' => $groupId, 'name' => 'Принимать заявки', 'scope' => 'guild',
        'slug' => 'podtverzdenie-ili-otklonenie-zaiavok',
    ]);
    $this->base = '/api/v1/guilds/'.$this->guild->id;
    $this->actingAs($this->officer);
});

it('retains the original party character when a shared guild card is archived', function () {
    $id = $this->postJson($this->base.'/shadow-members', ['name' => 'Guest'])->assertCreated()->json('data.character_id');
    $partyId = $this->postJson('/api/v1/constant-parties', [
        'game_id' => $this->game->id, 'leader_character_id' => $this->leader->id, 'name' => 'Raid',
    ])->assertCreated()->json('data.id');
    $party = '/api/v1/constant-parties/'.$partyId;
    $memberId = ConstantParty::findOrFail($partyId)->members()->create(['character_id' => $id, 'joined_at' => now()])->id;
    $this->deleteJson($this->base.'/shadow-members/'.$id)->assertNoContent();
    $this->assertDatabaseMissing('guild_members', ['character_id' => $id]);
    $this->assertDatabaseHas('characters', ['id' => $id, 'shadow_guild_id' => null, 'shadow_party_id' => $partyId, 'shadow_archived_at' => null]);
    $this->assertDatabaseHas('constant_party_members', ['constant_party_id' => $partyId, 'character_id' => $id]);
    $this->postJson($party.'/shadow-members/'.$id.'/link')->assertCreated();

    $this->deleteJson($party.'/members/'.$memberId)->assertNoContent();
    expect(Character::findOrFail($id)->shadow_archived_at)->not->toBeNull();
    $this->assertDatabaseMissing('constant_party_members', ['character_id' => $id]);
    $this->assertDatabaseHas('constant_party_former_members', ['constant_party_id' => $partyId, 'character_id' => $id]);
    $this->assertDatabaseMissing('constant_party_claim_links', ['character_id' => $id]);
});

it('adds, edits, filters and archives an unowned member without exposing the card in the public character catalog', function () {
    $id = $this->postJson($this->base.'/shadow-members', ['name' => ' Лиса '])->assertCreated()
        ->assertJsonPath('data.name', 'Лиса')->assertJsonPath('data.is_shadow', true)->json('data.character_id');
    $path = $this->base.'/shadow-members';
    $this->postJson($path, ['name' => 'ЛИСА'])->assertUnprocessable()->assertJsonValidationErrors('allow_duplicate');
    $second = $this->postJson($path, ['name' => 'ЛИСА', 'allow_duplicate' => true])
        ->assertCreated()->json('data.character_id');
    $this->patchJson("$path/$second", ['name' => 'Лисёнок'])->assertOk()->assertJsonPath('data.name', 'Лисёнок');
    $this->getJson($this->base.'/roster?account_status=shadow')->assertOk()->assertJsonCount(2, 'data');
    $this->getJson($this->base.'/roster?account_status=owned')->assertOk()->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.character_id', $this->leader->id);
    $this->getJson($this->base.'/roster?account_status=invalid')->assertUnprocessable();
    $this->getJson('/api/v1/games/'.$this->game->id.'/characters')->assertOk()->assertJsonCount(1, 'data');
    $this->getJson('/api/v1/games/'.$this->game->id."/characters/$id")->assertNotFound();
    $link = $this->postJson("$path/$id/claim-link")->assertCreated()->json('path');
    $this->deleteJson("$path/$id")->assertNoContent();
    expect(Character::findOrFail($id)->shadow_archived_at)->not->toBeNull();
    expect(GuildActivityLog::query()->where('action', 'member.left')->latest('id')->firstOrFail()->metadata['character_id'])
        ->toBe($id);
    $this->assertDatabaseMissing('guild_members', ['character_id' => $id]);
    $this->assertDatabaseMissing('guild_shadow_claim_links', ['character_id' => $id]);
    $this->postJson("/api/v1/shadow-claims/$id/preview", ['token' => parse_url($link, PHP_URL_FRAGMENT)])->assertGone();
    $this->deleteJson("$path/{$this->leader->id}")->assertNotFound();
});

it('delegates management and linking independently and validates class and tag scope before saving', function () {
    $path = $this->base.'/shadow-members';
    $this->actingAs($this->player)->postJson($path, ['name' => 'Лиса'])->assertNotFound();
    $member = Character::create($this->world + ['name' => 'Игрок', 'user_id' => $this->player->id]);
    $role = GuildRole::create(['guild_id' => $this->guild->id, 'slug' => 'roster', 'name' => 'Состав']);
    $this->guild->members()->create(['character_id' => $member->id, 'guild_role_id' => $role->id]);
    $this->postJson($path, ['name' => 'Лиса'])->assertForbidden();
    $role->permissions()->attach(Permission::where('slug', 'manage-shadow-members')->firstOrFail());
    $id = $this->postJson($path, ['name' => 'Лиса'])->assertCreated()->json('data.character_id');
    $this->postJson("$path/$id/claim-link")->assertForbidden();
    $this->patchJson("$path/$id", ['name' => 'Новое имя', 'guild_tag_ids' => [999]])->assertUnprocessable();
    $this->patchJson("$path/$id", ['name' => 'Новое имя', 'game_class_ids' => [999]])->assertUnprocessable();
    expect(Character::findOrFail($id)->name)->toBe('Лиса');
});

it('shows delegated roster permissions and renames only active shadow members of that guild', function () {
    $class = GameClass::create(['game_id' => $this->game->id, 'name' => 'Mage', 'slug' => 'mage']);
    $id = $this->postJson($this->base.'/shadow-members', [
        'name' => 'Лиса',
        'game_class_ids' => [$class->id],
    ])->assertCreated()->json('data.character_id');
    $profile = $this->base.'/roster/'.$id;
    $update = $this->base.'/shadow-members/'.$id;
    $player = Character::create($this->world + ['name' => 'Маг', 'user_id' => $this->player->id]);
    $role = GuildRole::create(['guild_id' => $this->guild->id, 'slug' => 'deputy', 'name' => 'Заместитель']);
    $this->guild->members()->create(['character_id' => $player->id, 'guild_role_id' => $role->id]);
    $role->permissions()->attach(Permission::where('slug', 'link-shadow-members')->firstOrFail());

    $this->actingAs($this->player)->getJson($profile)->assertOk()
        ->assertJsonPath('my_permission_slugs', ['link-shadow-members']);
    $this->patchJson($update, ['name' => 'Новое имя'])->assertForbidden();
    $role->permissions()->attach(Permission::where('slug', 'manage-shadow-members')->firstOrFail());
    $this->getJson($profile)->assertOk()
        ->assertJsonPath('my_permission_slugs', fn (array $slugs) => in_array('manage-shadow-members', $slugs, true));
    $this->patchJson($this->base.'/shadow-members/'.$player->id, ['name' => 'Луна'])->assertNotFound();
    $this->patchJson($update, ['name' => '  '])->assertUnprocessable()->assertJsonValidationErrors('name');
    $this->patchJson($update, ['name' => 'Маг'])->assertUnprocessable()->assertJsonValidationErrors('allow_duplicate');
    $this->patchJson($update, ['name' => ' Луна '])->assertOk()
        ->assertJsonPath('data.name', 'Луна')
        ->assertJsonPath('data.game_classes.0.id', $class->id);
    $this->getJson($profile)->assertOk()->assertJsonPath('data.name', 'Луна');
    $this->deleteJson($update)->assertNoContent();
    $this->patchJson($update, ['name' => 'Архив'])->assertNotFound();
});

it('reserves a Unicode nickname only for an owned character and detects a server merge collision', function () {
    $this->postJson($this->base.'/shadow-members', ['name' => 'Лиса'])->assertCreated();
    $this->actingAs($this->player)->postJson('/api/v1/characters', $this->world + ['name' => 'ЛИСА'])->assertCreated();
    $this->postJson('/api/v1/characters', $this->world + ['name' => ' лиса '])->assertUnprocessable()->assertJsonValidationErrors('name');
    expect(fn () => Character::create($this->world + ['user_id' => $this->officer->id, 'name' => 'лиса']))
        ->toThrow(UniqueConstraintViolationException::class);
    $server = Server::create([
        'game_id' => $this->game->id, 'localization_id' => $this->loc->id, 'name' => 'Юг', 'slug' => 'south', 'is_active' => true,
    ]);
    $this->postJson('/api/v1/characters', ['name' => 'лиса', 'server_id' => $server->id] + $this->world)->assertCreated();
    expect(fn () => app(MergeServersAction::class)($this->game, $this->loc, $server->id, [$this->server->id]))
        ->toThrow(HttpException::class, 'До объединения устраните совпадение ника');
    expect($this->server->fresh()->is_merging)->toBeFalse();
});

it('checks the destination nickname on rename and transfer while allowing a shadow namesake', function () {
    $server = Server::create([
        'game_id' => $this->game->id,
        'localization_id' => $this->loc->id,
        'name' => 'Юг',
        'slug' => 'south',
        'is_active' => true,
    ]);
    $this->postJson($this->base.'/shadow-members', ['name' => 'Ёж'])->assertCreated();
    $character = Character::create($this->world + ['user_id' => $this->player->id, 'name' => 'Игрок']);
    $path = '/api/v1/characters/'.$character->id;
    $this->actingAs($this->player)->putJson($path, ['name' => 'лидер'] + $this->world)
        ->assertUnprocessable()->assertJsonValidationErrors('name');
    $this->putJson($path, ['name' => 'ЁЖ'] + $this->world)->assertOk();
    $this->postJson('/api/v1/characters', ['name' => 'Еж'] + $this->world)->assertCreated();
    $south = ['server_id' => $server->id, 'name' => 'ёж'] + $this->world;
    Character::create($south + ['user_id' => $this->officer->id]);
    $this->putJson($path, $south)->assertUnprocessable()->assertJsonValidationErrors('name');
    expect($character->fresh()->server_id)->toBe($this->server->id);
    $this->putJson($path, ['name' => 'Еж'] + $south)->assertOk();
    expect($character->fresh()->server_id)->toBe($server->id);
});

it('only combines the exact shadow chosen by applicant and reviewer or inviter and recipient', function (bool $invitation) {
    $id = $this->postJson($this->base.'/shadow-members', ['name' => 'Лиса'])->assertCreated()->json('data.character_id');
    $other = $this->postJson($this->base.'/shadow-members', ['name' => 'лиса', 'allow_duplicate' => true])
        ->assertCreated()->json('data.character_id');
    $target = Character::create($this->world + ['user_id' => $this->player->id, 'name' => 'ЛИСА']);
    $this->actingAs($this->player)->getJson($this->base.'/shadow-matches/'.$target->id)->assertOk()->assertJsonCount(2, 'data');
    $joined = now()->subMonth()->startOfSecond();
    $entryRole = $this->guild->roles()->create(['name' => 'Участник', 'slug' => 'member', 'priority' => 1]);
    $officerRole = $this->guild->roles()->create(['name' => 'Офицер', 'slug' => 'officer', 'priority' => 5]);
    $this->guild->members()->where('character_id', $id)->update(['joined_at' => $joined, 'guild_role_id' => $officerRole->id]);
    $payload = ['character_id' => $target->id, 'shadow_character_id' => $id];
    if ($invitation) {
        $this->actingAs($this->officer);
    }
    $application = $this->postJson($this->base.($invitation ? '/invitations' : '/applications'), $payload)
        ->assertCreated()->assertJsonPath('data.shadow_character_id', $id)->json('data.id');
    $this->actingAs($invitation ? $this->player : $this->officer);
    $path = $this->base."/applications/$application/".($invitation ? 'accept-invitation' : 'approve');
    $this->postJson($path, ['shadow_character_id' => $other])->assertUnprocessable();
    $this->postJson($path, ['shadow_character_id' => $id])->assertOk();
    $this->assertDatabaseHas('guild_shadow_claims', [
        'character_id' => $id, 'target_character_id' => $target->id, 'user_id' => $this->player->id,
        'officer_id' => $this->officer->id, 'source' => $invitation ? 'invitation' : 'application',
    ]);
    $this->assertDatabaseMissing('characters', ['id' => $id]);
    $this->assertDatabaseHas('guild_members', [
        'character_id' => $target->id, 'guild_role_id' => $entryRole->id, 'joined_at' => $joined,
    ]);
    $this->assertDatabaseHas('guild_applications', ['id' => $application, 'shadow_character_id' => $id, 'status' => 'approved']);
    $this->assertDatabaseHas('guild_members', ['character_id' => $other]);
    $this->assertDatabaseMissing('guild_members', ['character_id' => $id]);
    $this->getJson($this->base."/roster/$id")->assertOk()->assertJsonPath('data.character_id', $target->id);
    $this->postJson($path, ['shadow_character_id' => $id])->assertStatus($invitation ? 404 : 422);
    $this->assertDatabaseCount('guild_shadow_claims', 1);
    $joins = $this->getJson($this->base.'/activity?action=member.joined')->assertOk()->json('data');
    $targetJoins = collect($joins)->where('subject.name', $target->name);
    if ($invitation) {
        $entry = $targetJoins->sole();
        expect($entry['metadata']['invited_by_character_name'])->toBe($this->leader->name)
            ->and($entry['actor']['id'])->toBe($this->player->id);
    } else {
        expect($targetJoins)->toBeEmpty();
    }
})->with([true, false]);
