<?php

namespace App\Actions\Server;

use Domains\Game\Jobs\ProcessServerMerge;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Game\Models\ServerMerge;
use Domains\Guild\Models\Guild;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

class MergeServersAction
{
    public function __construct(private CreateServerAction $createServer) {}

    /**
     * @param  int|array{name: string, slug: string}  $target
     * @param  array<int, int>  $sourceServerIds
     */
    public function __invoke(
        Game $game,
        Localization $localization,
        int|array $target,
        array $sourceServerIds,
        ?int $requestedByUserId = null,
    ): ServerMerge {
        if ($localization->game_id !== (int) $game->id) {
            throw new HttpException(404, 'Локализация не принадлежит этой игре.');
        }

        $sourceServerIds = array_map('intval', $sourceServerIds);

        if ($sourceServerIds === [] || (is_array($target) && count($sourceServerIds) < 2)) {
            throw new HttpException(422, 'Недостаточно исходных серверов для объединения.');
        }

        if (count($sourceServerIds) !== count(array_unique($sourceServerIds))) {
            throw new HttpException(422, 'Список объединяемых серверов содержит дубликаты.');
        }

        if (is_int($target) && in_array($target, $sourceServerIds, true)) {
            throw new HttpException(422, 'Целевой сервер не должен входить в список объединяемых.');
        }

        $merge = DB::transaction(function () use (
            $game,
            $localization,
            $target,
            $sourceServerIds,
            $requestedByUserId,
        ): ServerMerge {
            $serverIds = is_int($target) ? [...$sourceServerIds, $target] : $sourceServerIds;
            $servers = Server::query()
                ->whereIn('id', $serverIds)
                ->orderBy('id')
                ->lockForUpdate()
                ->get();

            if ($servers->count() !== count($serverIds)) {
                throw new HttpException(422, 'Не все серверы найдены.');
            }

            foreach ($servers as $server) {
                if (
                    (int) $server->game_id !== (int) $game->id
                    || (int) $server->localization_id !== (int) $localization->id
                ) {
                    throw new HttpException(422, 'Все серверы должны относиться к выбранной игре и локализации.');
                }

                if ($server->merged_into_server_id !== null) {
                    throw new HttpException(422, 'Один из серверов уже был объединен.');
                }

                if ($server->is_merging) {
                    throw new HttpException(422, 'Один из серверов уже участвует в объединении.');
                }
            }

            $collision = DB::table('characters')
                ->whereIn('server_id', $serverIds)
                ->whereNotNull('owned_name')
                ->groupBy('owned_name')
                ->havingRaw('COUNT(*) > 1')
                ->value('owned_name');
            if ($collision !== null) {
                throw new HttpException(422, "До объединения устраните совпадение ника «{$collision}» на выбранных серверах.");
            }

            $guildSlug = Guild::query()
                ->whereIn('server_id', $serverIds)
                ->groupBy('slug')
                ->havingRaw('COUNT(*) > 1')
                ->value('slug');
            if ($guildSlug !== null) {
                throw new HttpException(422, "До объединения устраните совпадение слага гильдий «{$guildSlug}» на выбранных серверах.");
            }

            if (is_array($target)) {
                try {
                    $targetServerId = ($this->createServer)($game, $localization, $target)->id;
                } catch (UniqueConstraintViolationException) {
                    throw ValidationException::withMessages([
                        'new_server.slug' => 'Сервер с таким слагом уже есть в этой локализации.',
                    ]);
                }
                $serverIds[] = $targetServerId;
            } else {
                $targetServerId = $target;
            }

            $totals = [
                ServerMerge::STAGE_CHARACTERS => DB::table('characters')
                    ->whereIn('server_id', $sourceServerIds)
                    ->count(),
                ServerMerge::STAGE_GUILDS => DB::table('guilds')
                    ->whereIn('server_id', $sourceServerIds)
                    ->count(),
                ServerMerge::STAGE_CONSTANT_PARTIES => DB::table('constant_parties')
                    ->whereIn('server_id', $sourceServerIds)
                    ->count(),
                ServerMerge::STAGE_SERVER_GROUPS => DB::table('server_group_server')
                    ->whereIn('server_id', $sourceServerIds)
                    ->count(),
            ];

            $progress = collect($totals)
                ->map(fn (int $total): array => ['total' => $total, 'processed' => 0])
                ->all();

            Server::query()
                ->whereIn('id', $serverIds)
                ->update(['is_merging' => true]);

            Server::query()
                ->whereIn('id', $sourceServerIds)
                ->update(['is_active' => false]);

            return ServerMerge::query()->create([
                'game_id' => $game->id,
                'localization_id' => $localization->id,
                'target_server_id' => $targetServerId,
                'requested_by_user_id' => $requestedByUserId,
                'source_server_ids' => array_values($sourceServerIds),
                'status' => ServerMerge::STATUS_PENDING,
                'current_stage' => ServerMerge::STAGE_CHARACTERS,
                'total_records' => array_sum($totals),
                'processed_records' => 0,
                'progress' => $progress,
            ]);
        }, 3);

        return ProcessServerMerge::dispatchFor($merge);
    }
}
