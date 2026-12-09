<?php

namespace App\Http\Controllers\Api;

use App\Filters\CharacterFilter;
use App\Http\Controllers\Controller;
use App\Http\Requests\Guild\IssueShadowClaimLinkRequest;
use App\Http\Requests\Guild\ShadowClaimRequest;
use Domains\Guild\Actions\ShadowClaimLinkAction;
use Domains\Guild\Actions\ShadowClaimService;
use Domains\Guild\Models\Guild;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class ShadowClaimController extends Controller
{
    public function __construct(
        private ShadowClaimLinkAction $links,
        private ShadowClaimService $claims,
    ) {}

    public function candidates(Request $request, Guild $guild, int $character): JsonResponse
    {
        $data = $request->validate(['query' => ['required', 'string', 'min:1', 'max:255']]);
        $this->links->activeCharacter($guild, $character);
        $characters = $this->links->eligibleTargets($guild)
            ->filter(new CharacterFilter(new Request($data)))
            ->orderBy('name')->orderBy('id')->limit(20)->get(['id', 'name']);

        return response()->json(['data' => $characters->map->only(['id', 'name'])]);
    }

    public function status(Request $request, Guild $guild, int $character): JsonResponse
    {
        $request->validate(['target_character_id' => ['sometimes', 'integer', 'min:1']]);

        return response()->json($this->links->status($guild, $character, $request->integer('target_character_id') ?: null));
    }

    public function issue(IssueShadowClaimLinkRequest $request, Guild $guild, int $character): JsonResponse
    {
        return response()->json($this->links->issue($guild, $character, $request->user(), $request->validated()), 201)
            ->header('Cache-Control', 'no-store');
    }

    public function revoke(Request $request, Guild $guild, int $character): Response
    {
        $this->links->revoke($guild, $character, $request->user());

        return response()->noContent();
    }

    public function preview(ShadowClaimRequest $request, int $character): JsonResponse
    {
        return response()->json($this->claims->preview($character, $request->validated('token'), $request->user()))
            ->header('Cache-Control', 'no-store');
    }

    public function draft(ShadowClaimRequest $request, int $character): Response
    {
        $this->claims->saveDraft($character, $request->user(), $request->validated());

        return response()->noContent();
    }

    public function confirm(ShadowClaimRequest $request, int $character): JsonResponse
    {
        return response()->json($this->claims->confirm($character, $request->user(), $request->validated()));
    }
}
