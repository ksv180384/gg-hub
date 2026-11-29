<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Guild\ApplyGuildRosterImportRequest;
use App\Http\Requests\Guild\PreviewGuildRosterImportRequest;
use Domains\Guild\Actions\ApplyGuildRosterImportAction;
use Domains\Guild\Actions\PreviewGuildRosterImportAction;
use Domains\Guild\Models\Guild;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Str;

class GuildRosterImportController extends Controller
{
    public function preview(
        PreviewGuildRosterImportRequest $request,
        Guild $guild,
        PreviewGuildRosterImportAction $preview,
    ): JsonResponse {
        return response()->json([
            ...$preview($guild, $request->validated('rows'), $request->user()),
            'operation_id' => (string) Str::uuid(),
        ]);
    }

    public function apply(
        ApplyGuildRosterImportRequest $request,
        Guild $guild,
        ApplyGuildRosterImportAction $apply,
    ): JsonResponse {
        return response()->json($apply($guild, $request->validated(), $request->user()));
    }
}
