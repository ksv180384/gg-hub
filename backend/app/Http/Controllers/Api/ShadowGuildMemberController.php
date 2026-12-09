<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Guild\SaveShadowMemberRequest;
use Domains\Character\Models\Character;
use Domains\Guild\Actions\GetGuildRosterMemberAction;
use Domains\Guild\Actions\GetUserGuildPermissionSlugsAction;
use Domains\Guild\Actions\MatchShadowGuildMemberAction;
use Domains\Guild\Actions\SaveShadowGuildMemberAction;
use Domains\Guild\Models\Guild;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;

class ShadowGuildMemberController extends Controller
{
    public function __construct(
        private SaveShadowGuildMemberAction $save,
        private GetGuildRosterMemberAction $getMember,
    ) {}

    public function matches(
        Request $request,
        Guild $guild,
        Character $character,
        GetUserGuildPermissionSlugsAction $permissions,
        MatchShadowGuildMemberAction $match,
    ): JsonResponse {
        $user = $request->user();
        if ((int) $character->user_id !== (int) $user->id) {
            abort_unless(($permissions)($user, $guild)->contains('link-shadow-members'), 403);
        }
        abort_unless($character->user_id && (int) $character->server_id === (int) $guild->server_id, 404);

        $candidates = $match->candidates($guild, $character)->with(['guildMember', 'gameClasses'])->orderBy('id')->get();

        return response()->json(['data' => $candidates->map(fn (Character $candidate) => [
            'id' => $candidate->id,
            'name' => $candidate->name,
            'joined_at' => $candidate->guildMember?->joined_at?->toDateString(),
            'classes' => $candidate->gameClasses->map(fn ($class) => $class->name_ru ?? $class->name),
        ])]);
    }

    public function store(SaveShadowMemberRequest $request, Guild $guild): JsonResponse
    {
        $character = ($this->save)($guild, $request->validated());

        return ($this->getMember)($guild, $character->id)->response()->setStatusCode(201);
    }

    public function update(SaveShadowMemberRequest $request, Guild $guild, Character $character): JsonResponse
    {
        ($this->save)($guild, $request->validated(), $character);

        return ($this->getMember)($guild, $character->id)->response();
    }

    public function destroy(Guild $guild, Character $character): Response
    {
        DB::transaction(function () use ($guild, $character) {
            Guild::query()->lockForUpdate()->findOrFail($guild->id);
            $shadow = Character::query()->activeShadowsIn($guild->id)->lockForUpdate()->findOrFail($character->id);
            $partyMember = $shadow->constantPartyMemberships()->orderBy('id')->lockForUpdate()->first();
            $shadow->update($partyMember
                ? ['shadow_guild_id' => null, 'shadow_party_id' => $partyMember->constant_party_id]
                : ['shadow_archived_at' => now()]);
            $shadow->guildMember->delete();
            DB::table('guild_shadow_claim_links')->where('character_id', $shadow->id)->delete();
            DB::table('guild_shadow_claim_drafts')->where('character_id', $shadow->id)->delete();
        }, 3);

        return response()->noContent();
    }
}
