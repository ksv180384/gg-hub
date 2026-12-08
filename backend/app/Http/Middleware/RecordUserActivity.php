<?php

namespace App\Http\Middleware;

use Closure;
use Domains\User\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RecordUserActivity
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);
        $user = $request->hasSession() ? $request->user() : null;

        if (! $user instanceof User) {
            return $response;
        }

        $now = now();
        $minuteStart = $now->copy()->startOfMinute()->timestamp;
        if ($user->last_activity_at === null || $user->last_activity_at < $minuteStart) {
            User::query()->whereKey($user->id)->toBase()
                ->where(fn (Builder $query) => $query->whereNull('last_activity_at')
                    ->orWhere('last_activity_at', '<', $minuteStart))
                ->update(['last_activity_at' => $now->timestamp]);
        }

        return $response;
    }
}
