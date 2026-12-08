<?php

namespace Domains\Raid\Actions;

use App\Actions\GuildActivity\RecordGuildActivityAction;
use App\GuildActivityLog;
use Domains\Guild\Support\LockGuildParticipants;
use Domains\Raid\Models\Raid;
use Domains\Raid\Models\RaidApplication;
use Domains\User\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class SetRaidCompositionAction
{
    public function __construct(private RecordGuildActivityAction $recordActivity) {}

    /**
     * Устанавливает состав рейда: список участников и их слоты.
     * В рейд можно добавить только персонажей, состоящих в гильдии рейда.
     * Рейд с дочерними рейдами не может иметь участников.
     *
     * @param  array<int, array{character_id: int, slot_index: int|null}>  $members  [ ['character_id' => 1, 'slot_index' => 0], ... ]
     */
    public function __invoke(User $user, Raid $raid, array $members): Raid
    {
        return DB::transaction(function () use ($user, $raid, $members): Raid {
            LockGuildParticipants::forWrite($raid->guild_id, array_column($members, 'character_id'));

            $lockedRaid = Raid::query()->lockForUpdate()->findOrFail($raid->id);
            $hasMembers = count(array_filter(
                $members,
                fn ($member) => (int) ($member['character_id'] ?? 0) > 0,
            )) > 0;

            if ($hasMembers && $lockedRaid->children()->exists()) {
                throw ValidationException::withMessages([
                    'members' => ['Рейд с дочерними рейдами не может иметь прикреплённых участников. Сначала перенесите или удалите дочерние рейды.'],
                ]);
            }

            $guildCharacterIds = $lockedRaid->guild->members()->pluck('character_id')->flip();
            $previousSlots = $lockedRaid->members()
                ->pluck('raid_members.slot_index', 'characters.id')
                ->all();

            $syncData = [];
            foreach ($members as $item) {
                $characterId = (int) ($item['character_id'] ?? 0);
                $slotIndex = isset($item['slot_index']) ? (int) $item['slot_index'] : null;
                if ($characterId > 0 && $guildCharacterIds->has($characterId)) {
                    $syncData[$characterId] = ['slot_index' => $slotIndex];
                }
            }

            $currentSlots = array_map(fn (array $member) => $member['slot_index'], $syncData);
            $removedCharacterIds = array_keys(array_diff_key($previousSlots, $currentSlots));
            $addedCharacterIds = array_keys(array_diff_key($currentSlots, $previousSlots));

            $lockedRaid->members()->sync($syncData);

            $oldSlots = array_diff_assoc($previousSlots, $currentSlots);
            $newSlots = array_diff_assoc($currentSlots, $previousSlots);
            if ($oldSlots !== [] || $newSlots !== []) {
                ($this->recordActivity)(
                    $lockedRaid->guild_id, $user, GuildActivityLog::CATEGORY_RAIDS, 'raid.composition_updated',
                    "Изменена расстановка участников рейда «{$lockedRaid->name}».",
                    $lockedRaid, $lockedRaid->name, ['slots' => $oldSlots], ['slots' => $newSlots],
                );
            }

            if ($removedCharacterIds !== []) {
                $lockedRaid->applications()
                    ->whereIn('character_id', $removedCharacterIds)
                    ->where('status', RaidApplication::STATUS_ACCEPTED)
                    ->update([
                        'status' => RaidApplication::STATUS_REMOVED,
                        'decided_by' => $user->id,
                        'decided_at' => now(),
                    ]);
            }

            if ($addedCharacterIds !== []) {
                $lockedRaid->applications()
                    ->whereIn('character_id', $addedCharacterIds)
                    ->whereIn('status', [
                        RaidApplication::STATUS_PENDING,
                        RaidApplication::STATUS_REJECTED,
                        RaidApplication::STATUS_REMOVED,
                    ])
                    ->update([
                        'status' => RaidApplication::STATUS_ACCEPTED,
                        'decided_by' => $user->id,
                        'decided_at' => now(),
                    ]);
            }

            return $lockedRaid->load(['members:id,name']);
        });
    }
}
