<?php

namespace App\Http\Controllers\Api;

use App\Filters\EventHistoryTitleFilter;
use App\Http\Controllers\Controller;
use App\Http\Requests\EventHistory\StoreEventHistoryTitleRequest;
use App\Http\Requests\EventHistory\UpdateEventHistoryTitleRequest;
use App\Http\Resources\EventHistory\EventHistoryTitleResource;
use Domains\Event\Actions\CreateEventHistoryTitleAction;
use Domains\Event\Actions\DeleteEventHistoryTitleAction;
use Domains\Event\Actions\ListEventHistoryTitlesAction;
use Domains\Event\Actions\UpdateEventHistoryTitleAction;
use Domains\Event\Models\EventHistoryTitle;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Validation\ValidationException;

class EventHistoryTitleController extends Controller
{
    public function __construct(
        private readonly ListEventHistoryTitlesAction $listEventHistoryTitlesAction,
        private readonly CreateEventHistoryTitleAction $createEventHistoryTitleAction,
        private readonly DeleteEventHistoryTitleAction $deleteEventHistoryTitleAction,
        private readonly UpdateEventHistoryTitleAction $updateEventHistoryTitleAction,
    ) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $requestedLimit = $request->query('limit');
        $limit = is_numeric($requestedLimit) ? max(1, (int) $requestedLimit) : 10;

        $titles = ($this->listEventHistoryTitlesAction)(
            new EventHistoryTitleFilter($request),
            $requestedLimit === '0' ? null : $limit,
        );

        return EventHistoryTitleResource::collection($titles);
    }

    public function store(StoreEventHistoryTitleRequest $request): JsonResponse
    {
        $validated = $request->validated();
        $title = ($this->createEventHistoryTitleAction)(
            $validated['name'],
            $validated['dkp_base_points'] ?? null,
            (bool) ($validated['distribute_dkp_to_participants'] ?? false),
        );

        return (new EventHistoryTitleResource($title->loadCount('histories')))
            ->response()
            ->setStatusCode(201);
    }

    public function update(
        UpdateEventHistoryTitleRequest $request,
        EventHistoryTitle $eventHistoryTitle,
    ): EventHistoryTitleResource {
        $validated = $request->validated();

        $title = ($this->updateEventHistoryTitleAction)($eventHistoryTitle, $validated);

        return new EventHistoryTitleResource($title->loadCount('histories'));
    }

    public function destroy(EventHistoryTitle $eventHistoryTitle): JsonResponse
    {
        try {
            ($this->deleteEventHistoryTitleAction)($eventHistoryTitle);
        } catch (ValidationException $e) {
            return response()->json([
                'message' => $e->getMessage(),
                'errors' => $e->errors(),
            ], 422);
        }

        return response()->json()->setStatusCode(204);
    }
}
