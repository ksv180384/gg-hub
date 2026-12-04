<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\Notifications\NotificationTextSanitizer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class AdminTestingController extends Controller
{
    public function telegram(Request $request, NotificationTextSanitizer $sanitizer): JsonResponse
    {
        $data = $request->validate(['message' => ['nullable', 'string', 'max:4000']]);
        $message = $sanitizer->clean($data['message'] ?? '');
        $channel = (string) config('logging.notifications_channel', 'notification-hub');
        Log::channel($channel)->info(trim($message) === '' ? 'Тестовое сообщение для проверки отправки в Telegram.' : $message);

        return response()->json([
            'message' => 'Тестовое сообщение отправлено в Telegram.',
        ]);
    }

    public function email(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email', 'max:255'],
            'message' => ['required', 'string', 'max:4000'],
        ]);

        Mail::raw(
            "Это тестовое сообщение для проверки отправки почты.\n\n{$data['message']}",
            function ($mail) use ($data): void {
                $mail
                    ->to($data['email'])
                    ->subject('Тестовое сообщение');
            },
        );

        return response()->json([
            'message' => 'Тестовое сообщение отправлено на email.',
        ]);
    }
}
