<?php

namespace Tests\Support;

use Domains\Character\Models\Character;
use Domains\User\Models\User;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Database\Events\TransactionBeginning;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Concurrency;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Http;
use RuntimeException;

final class ShadowRaceRequests
{
    public static function checkDatabase(): void
    {
        $name = (string) env('SHADOW_CONCURRENCY_DATABASE', '');
        if (! app()->environment('testing') || ! preg_match('/^[a-z0-9_]+_(?:test|check)$/D', $name)
            || ! in_array(DB::connection()->getDriverName(), ['mysql', 'mariadb'], true)
            || DB::selectOne('SELECT DATABASE() AS name')->name !== $name) {
            throw new RuntimeException('Укажите изолированную тестовую MariaDB с суффиксом _test или _check.');
        }
    }

    public static function pair(string $path, array $payload, array $userIds): array
    {
        return self::parallel(array_map(fn ($id) => [$path, $payload, $id], $userIds));
    }

    /** @param array{array{string, array, int}, array{string, array, int}} $requests */
    public static function parallel(array $requests): array
    {
        $barrier = sys_get_temp_dir().'/shadow-race-'.bin2hex(random_bytes(12));
        mkdir($barrier, 0700);
        try {
            $jobs = [];
            foreach ($requests as $position => [$path, $payload, $id]) {
                $jobs[] = static fn () => self::send($path, $payload, $id, $position, $barrier);
            }

            return Concurrency::driver('process')->run($jobs);
        } finally {
            foreach ([0, 1] as $position) {
                if (is_file($barrier.'/'.$position)) {
                    unlink($barrier.'/'.$position);
                }
            }
            rmdir($barrier);
        }
    }

    public static function send(string $path, array $payload, int $id, int $position, string $barrier): int
    {
        self::checkDatabase();
        config(['cache.default' => 'array', 'session.driver' => 'array', 'logging.notifications_channel' => 'null']);
        Http::fake();
        Auth::setUser(User::findOrFail($id));
        $bothReady = static function () use ($barrier, $position): void {
            touch($barrier.'/'.$position);
            $deadline = microtime(true) + 10;
            while (! is_file($barrier.'/'.(1 - $position))) {
                if (microtime(true) >= $deadline) {
                    throw new RuntimeException('Второй запрос не дошёл до точки синхронизации.');
                }
                usleep(5000);
            }
        };
        if ($path === '/api/v1/characters') {
            // Both requests passed nickname validation and are about to INSERT.
            Character::creating($bothReady);
        } else {
            // Both requests passed validation and opened their transactions before taking any row lock.
            Event::listen(TransactionBeginning::class, $bothReady);
        }
        $request = Request::create($path, 'POST', server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_ACCEPT' => 'application/json',
        ], content: json_encode($payload, JSON_THROW_ON_ERROR));
        $kernel = app(Kernel::class);
        $response = $kernel->handle($request);
        $kernel->terminate($request, $response);

        return $response->getStatusCode();
    }
}
