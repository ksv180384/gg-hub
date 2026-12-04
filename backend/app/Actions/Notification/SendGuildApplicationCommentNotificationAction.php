<?php

namespace App\Actions\Notification;

use App\Services\Notifications\NotificationTextSanitizer;
use Domains\Guild\Models\GuildApplication;
use Illuminate\Support\Facades\Log;

/**
 * Отправляет уведомление о новом комментарии к заявке в гильдию
 * через notification-gg-hub. Выполняется после отправки HTTP-ответа,
 * чтобы не замедлять запрос.
 */
class SendGuildApplicationCommentNotificationAction
{
    public function __construct(private NotificationTextSanitizer $sanitizer) {}

    public function commentCreated(GuildApplication $application): void
    {
        $url = $this->buildApplicationUrl($application);
        $name = $this->sanitizer->clean((string) $application->guild?->name);
        $guildLabel = $name === '' ? '' : " в гильдию «{$name}»";
        $message = "Новый комментарий к заявке №{$application->id}{$guildLabel}.\n{$url}";
        $channel = (string) config('logging.notifications_channel', 'notification-hub');
        dispatch(fn () => Log::channel($channel)->info($message))->afterResponse();
    }

    private function buildApplicationUrl(GuildApplication $application): string
    {
        $application->loadMissing(['guild.game']);
        $guild = $application->guild;
        $base = $this->baseUrlWithGameSubdomain($guild?->game?->slug ?? null);

        return $base . '/guilds/' . $application->guild_id . '/applications/list/' . $application->id;
    }

    private function baseUrlWithGameSubdomain(?string $gameSlug): string
    {
        $raw = rtrim(config('app.frontend_url', config('app.url')), '/');
        $parsed = parse_url($raw);
        $scheme = ($parsed['scheme'] ?? 'http') . '://';
        $host = $parsed['host'] ?? 'localhost';
        $port = isset($parsed['port']) ? ':' . $parsed['port'] : '';

        if ($gameSlug) {
            $host = $gameSlug . '.' . $host;
        }

        return $scheme . $host . $port;
    }
}
