<?php

namespace App\Http\Controllers\Api;

use App\Actions\Notification\SendAdminTelegramNotificationAction;
use App\Http\Controllers\Controller;
use App\Http\Requests\Feedback\StoreFeedbackRequest;
use App\Http\Resources\FeedbackMessageResource;
use Domains\Feedback\Models\FeedbackMessage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class FeedbackController extends Controller
{
    public function store(StoreFeedbackRequest $request, SendAdminTelegramNotificationAction $notify): JsonResponse
    {
        $feedback = FeedbackMessage::create([
            'user_id' => $request->user()->id,
            'message' => $request->validated('message'),
        ]);

        $notify("Новое обращение №{$feedback->id} от пользователя №{$feedback->user_id}. Откройте раздел «Обращения» в админке.");

        return response()->json(['data' => ['id' => $feedback->id]], 201);
    }

    public function index(): AnonymousResourceCollection
    {
        $messages = FeedbackMessage::query()
            ->with('user:id,name,email')
            ->orderByDesc('id')
            ->cursorPaginate(20);

        return FeedbackMessageResource::collection($messages);
    }
}
