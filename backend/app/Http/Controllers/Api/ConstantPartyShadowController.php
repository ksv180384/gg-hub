<?php

namespace App\Http\Controllers\Api;

use App\Filters\CharacterFilter;
use App\Http\Controllers\Controller;
use App\Http\Requests\ConstantParty\IssuePartyClaimRequest;
use App\Http\Requests\ConstantParty\PartyClaimRequest;
use App\Http\Requests\ConstantParty\StorePartyShadowRequest;
use App\Http\Resources\Character\CharacterResource;
use App\Http\Resources\ConstantParty\ConstantPartyMemberResource;
use Domains\Character\Models\Character;
use Domains\ConstantParty\Actions\PartyShadowClaimAction;
use Domains\ConstantParty\Models\ConstantParty;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

class ConstantPartyShadowController extends Controller
{
    public function __construct(private PartyShadowClaimAction $claims) {}

    public function store(StorePartyShadowRequest $request, ConstantParty $constantParty): JsonResponse
    {
        $member = $this->claims->create($constantParty, $request->user(), $request->validated());

        return (new ConstantPartyMemberResource($member))->response()->setStatusCode(201);
    }

    public function candidates(Request $request, ConstantParty $constantParty): AnonymousResourceCollection
    {
        $this->claims->ensureLeader($constantParty, $request->user());
        $data = $request->validate(['query' => ['required', 'string', 'min:1', 'max:255']]);
        $characters = Character::query()->whereNotNull('user_id')
            ->where('server_id', $constantParty->server_id)
            ->filter(new CharacterFilter(new Request($data)))
            ->with(['user', 'gameClasses'])->orderBy('name')->limit(20)->get();

        return CharacterResource::collection($characters);
    }

    public function issue(IssuePartyClaimRequest $request, ConstantParty $constantParty, int $shadow): JsonResponse
    {
        $link = $this->claims->issue($constantParty, $shadow, $request->user(), $request->validated());

        return response()->json($link, 201)->header('Cache-Control', 'no-store');
    }

    public function revoke(Request $request, ConstantParty $constantParty, int $shadow): Response
    {
        $this->claims->revoke($constantParty, $shadow, $request->user());

        return response()->noContent();
    }

    public function preview(PartyClaimRequest $request, int $shadow): JsonResponse
    {
        return response()->json($this->claims->resolve($shadow, $request->validated('token'), $request->user()))
            ->header('Cache-Control', 'no-store');
    }

    public function confirm(PartyClaimRequest $request, int $shadow): JsonResponse
    {
        return response()->json($this->claims->resolve($shadow, $request->validated('token'), $request->user(), $request->validated('version')))
            ->header('Cache-Control', 'no-store');
    }
}
