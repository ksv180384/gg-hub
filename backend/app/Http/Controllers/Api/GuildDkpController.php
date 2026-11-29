<?php

namespace App\Http\Controllers\Api;

use App\Filters\GuildDkpLedgerFilter;
use App\Http\Controllers\Controller;
use App\Http\Requests\GuildDkp\AdjustGuildUserDkpRequest;
use App\Http\Requests\GuildDkp\ListGuildDkpLedgerRequest;
use App\Http\Resources\GuildDkp\GuildDkpLedgerEntryListResource;
use App\Http\Resources\GuildDkp\GuildUserDkpBalanceResource;
use Domains\Guild\Models\Guild;
use Domains\Guild\Support\LockGuildParticipants;
use Domains\GuildDkp\Actions\AdjustGuildUserDkpAction;
use Domains\GuildDkp\Actions\GetGuildUserDkpBalanceAction;
use Domains\GuildDkp\Actions\ListGuildDkpLedgerAction;
use Domains\GuildDkp\Actions\ResolveGuildMemberUserIdAction;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class GuildDkpController extends Controller
{
    public function __construct(
        private ListGuildDkpLedgerAction $listGuildDkpLedgerAction,
        private GetGuildUserDkpBalanceAction $getGuildUserDkpBalanceAction,
        private AdjustGuildUserDkpAction $adjustGuildUserDkpAction,
        private ResolveGuildMemberUserIdAction $resolveGuildMemberUserIdAction,
    ) {}

    public function ledger(ListGuildDkpLedgerRequest $request, Guild $guild): JsonResponse
    {
        if (! (bool) ($guild->dkp_enabled ?? false)) {
            return response()->json([
                'message' => 'Система ДКП отключена в этой гильдии.',
            ], 422);
        }

        $filter = new GuildDkpLedgerFilter($request);

        $perPage = (int) $request->input('per_page', 50);
        $perPage = $perPage >= 1 && $perPage <= 100 ? $perPage : 50;
        $page = max(1, (int) $request->input('page', 1));

        $paginator = ($this->listGuildDkpLedgerAction)($guild, $filter, [
            'page' => $page,
            'per_page' => $perPage,
        ]);

        return response()->json([
            'data' => GuildDkpLedgerEntryListResource::collection($paginator->items()),
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
        ]);
    }

    public function memberBalance(Guild $guild, int $character): GuildUserDkpBalanceResource|JsonResponse
    {
        if (! (bool) ($guild->dkp_enabled ?? false)) {
            return response()->json([
                'message' => 'Система ДКП отключена в этой гильдии.',
            ], 422);
        }

        $userId = ($this->resolveGuildMemberUserIdAction)($guild, $character);

        return new GuildUserDkpBalanceResource([
            'user_id' => $userId,
            'balance' => ($this->getGuildUserDkpBalanceAction)($guild, $userId, $character),
        ]);
    }

    public function adjustMemberBalance(
        AdjustGuildUserDkpRequest $request,
        Guild $guild,
        int $character,
    ): JsonResponse {
        $user = $request->user();
        abort_unless($user !== null, 403);

        $entry = DB::transaction(function () use ($request, $guild, $character, $user) {
            LockGuildParticipants::forWrite($guild->id);

            $userId = ($this->resolveGuildMemberUserIdAction)($guild, $character);

            return ($this->adjustGuildUserDkpAction)($guild, $userId, $user, [
                ...$request->validated(),
                'character_id' => $character,
            ]);
        }, 3);

        return (new GuildDkpLedgerEntryListResource($entry->load([
            'user:id,name',
            'actorUser:id,name',
            'character:id,name',
        ])))->response()->setStatusCode(201);
    }
}
