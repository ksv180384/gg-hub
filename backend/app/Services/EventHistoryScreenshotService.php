<?php

namespace App\Services;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;
use Throwable;

class EventHistoryScreenshotService
{
    private const MAX_SIZE = 1280;

    private const EXT = 'webp';

    public function store(UploadedFile $file, int $eventHistoryId): string
    {
        $baseDir = 'event-history/'.$eventHistoryId.'/screenshots';
        $disk = Storage::disk('public');
        $disk->makeDirectory($baseDir);

        $path = $baseDir.'/'.Str::uuid().'.'.self::EXT;
        $diskPath = $disk->path($path);

        $manager = app('image');
        $manager
            ->read($file->getRealPath())
            ->scaleDown(self::MAX_SIZE, self::MAX_SIZE)
            ->toWebp(quality: 88)
            ->save($diskPath);

        return url($disk->url($path));
    }

    public function deleteReportFiles(int $historyId): bool
    {
        try {
            if (! Storage::disk('public')->deleteDirectory('event-history/'.$historyId)) {
                throw new RuntimeException("Cannot delete attachments for event history {$historyId}.");
            }
            DB::table('expired_event_files')->where('event_history_id', $historyId)->delete();

            return true;
        } catch (Throwable $exception) {
            report($exception);

            return false;
        }
    }

    public function deleteByUrl(string $url, int $historyId): void
    {
        $name = basename((string) parse_url($url, PHP_URL_PATH));
        if (! Str::endsWith($name, '.'.self::EXT)) {
            return;
        }

        $disk = Storage::disk('public');
        $path = "event-history/{$historyId}/screenshots/{$name}";
        $publicUrl = $disk->url($path);
        if ($url === $publicUrl || $url === url($publicUrl)) {
            $disk->delete($path);
        }
    }
}
