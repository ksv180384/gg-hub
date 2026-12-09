<?php

namespace Domains\Guild\Actions;

use Domains\Character\Models\Character;
use Domains\Event\Models\EventHistory;
use Domains\Guild\Models\Guild;
use Domains\Guild\Models\GuildApplication;
use Domains\Guild\Models\GuildMember;
use Domains\GuildDkp\Actions\SyncEventHistoryDkpLedgerAction;
use Domains\GuildDkp\Actions\TransferShadowDkpAction;
use Domains\GuildDkp\Enums\GuildDkpLedgerSource;
use Domains\GuildDkp\Models\GuildDkpLedgerEntry;
use Domains\GuildDkp\Support\CalculateEventParticipantDkpPoints;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class MergeShadowGuildCharacterAction
{
    public function __construct(
        private TransferShadowDkpAction $transferDkp,
        private SyncEventHistoryDkpLedgerAction $syncEventDkp,
    ) {}

    /** @return array<string, array{label:string,shadow:string,target:string}> */
    public function preview(Guild $guild, Character $shadow, Character $target): array
    {
        $conflicts = [];
        $members = $guild->members()->whereIn('character_id', [$shadow->id, $target->id])->get()->keyBy('character_id');
        $oldMember = $members->get($shadow->id);
        $currentMember = $members->get($target->id);
        if ($oldMember && $currentMember && $oldMember->dkp_coefficient !== $currentMember->dkp_coefficient) {
            $conflicts['coefficient'] = [
                'label' => 'Коэффициент ДКП по умолчанию',
                'shadow' => (string) $oldMember->dkp_coefficient,
                'target' => (string) $currentMember->dkp_coefficient,
            ];
        }

        $histories = EventHistory::query()
            ->where('guild_id', $guild->id)
            ->whereHas('participants', fn ($query) => $query->where('character_id', $shadow->id))
            ->whereHas('participants', fn ($query) => $query->where('character_id', $target->id))
            ->with(['titleReference', 'participants.character:id,name'])
            ->orderBy('id')
            ->get();

        $awards = GuildDkpLedgerEntry::query()
            ->where('guild_id', $guild->id)
            ->whereIn('event_history_id', $histories->modelKeys())
            ->where('source', GuildDkpLedgerSource::Event)
            ->get(['event_history_id', 'event_history_participant_id', 'amount'])
            ->groupBy('event_history_id');

        foreach ($histories as $history) {
            $before = $awards->get($history->id, collect())->pluck('amount', 'event_history_participant_id');
            $conflicts['history_'.$history->id] = [
                'label' => trim('Посещение #'.$history->id.' '.$history->titleReference?->name.' '.$history->occurred_at?->format('d.m.Y')),
                'shadow' => $this->attendanceChoice($history, $shadow, $target, $before),
                'target' => $this->attendanceChoice($history, $target, $shadow, $before),
            ];
        }

        $raids = $this->activities('raid_members', 'raids', 'raid_id', $guild)
            ->join('raids', 'raids.id', '=', 'raid_members.raid_id')
            ->whereIn('character_id', [$shadow->id, $target->id])
            ->orderBy('raid_id')
            ->get(['raid_members.*', 'raids.name'])
            ->groupBy('raid_id');
        foreach ($raids as $raidId => $rows) {
            if ($rows->count() === 2) {
                $conflicts['raid_'.$raidId] = [
                    'label' => 'Рейд «'.$rows->first()->name.'»',
                    'shadow' => $this->describeSlot($rows->firstWhere('character_id', $shadow->id)),
                    'target' => $this->describeSlot($rows->firstWhere('character_id', $target->id)),
                ];
            }
        }

        return $conflicts;
    }

    /** @param array<string,string> $resolutions */
    public function __invoke(
        Guild $guild,
        Character $shadow,
        Character $target,
        array $resolutions = [],
        ?GuildApplication $acceptedInvitation = null,
    ): void {
        DB::transaction(function () use ($guild, $shadow, $target, $resolutions, $acceptedInvitation): void {
            Guild::query()->whereKey($guild->id)->lockForUpdate()->firstOrFail();
            $characters = Character::query()->whereKey([$shadow->id, $target->id])->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $shadow = $characters->get($shadow->id);
            $target = $characters->get($target->id);
            if (! $shadow || ! $target || $shadow->user_id !== null || $target->user_id === null
                || (int) $shadow->server_id !== (int) $guild->server_id || (int) $target->server_id !== (int) $guild->server_id) {
                throw ValidationException::withMessages(['character' => 'Персонажи недоступны для привязки на этом сервере.']);
            }

            $sourceMember = $guild->members()->where('character_id', $shadow->id)->lockForUpdate()->firstOrFail();
            $sourceMember->acceptedInvitation = $acceptedInvitation;
            $targetMember = GuildMember::query()->where('character_id', $target->id)->lockForUpdate()->first();
            if ($targetMember && (int) $targetMember->guild_id !== (int) $guild->id) {
                throw ValidationException::withMessages(['character' => 'Персонаж уже состоит в другой гильдии.']);
            }

            $conflicts = $this->preview($guild, $shadow, $target);
            foreach ($conflicts as $key => $conflict) {
                if (! in_array($resolutions[$key] ?? null, ['shadow', 'target'], true)) {
                    throw ValidationException::withMessages(['resolutions' => 'Выберите запись для сохранения: '.$conflict['label']]);
                }
            }

            $this->mergeMembership($guild, $sourceMember, $targetMember, $target, $resolutions);
            $this->mergeTags($guild, $shadow, $target);
            $rescore = [];
            foreach (array_keys($conflicts) as $key) {
                $discardId = $resolutions[$key] === 'shadow' ? $target->id : $shadow->id;
                if (str_starts_with($key, 'history_')) {
                    $historyId = (int) substr($key, 8);
                    DB::table('event_history_participants')->where('event_history_id', $historyId)->where('character_id', $discardId)->delete();
                    $rescore[] = $historyId;
                } elseif (str_starts_with($key, 'raid_')) {
                    DB::table('raid_members')->where('raid_id', (int) substr($key, 5))->where('character_id', $discardId)->delete();
                }
            }

            $this->moveReferences($guild, $shadow, $target);
            ($this->transferDkp)($guild, $shadow, (int) $target->user_id);
            foreach ($rescore as $historyId) {
                $history = EventHistory::query()->findOrFail($historyId);
                $previouslyScored = GuildDkpLedgerEntry::query()->where('event_history_id', $historyId)
                    ->where('source', GuildDkpLedgerSource::Event)->exists();
                if ($previouslyScored) {
                    ($this->syncEventDkp)($history, true);
                }
            }
        }, 3);
    }

    private function mergeMembership(Guild $guild, GuildMember $source, ?GuildMember $existing, Character $target, array $resolutions): void
    {
        if ($existing === null) {
            $source->update([
                'character_id' => $target->id,
                'guild_role_id' => $guild->newMemberRoleId(),
                'joined_at' => $source->joined_at ?? now(),
            ]);

            return;
        }

        if ($source->joined_at) {
            $existing->joined_at = $source->joined_at;
        }
        if (($resolutions['coefficient'] ?? null) === 'shadow') {
            $existing->dkp_coefficient = $source->dkp_coefficient;
        }
        $existing->save();
        DB::table('guild_activity_logs')->where('guild_id', $guild->id)
            ->where('subject_type', $source->getMorphClass())->where('subject_id', $source->id)
            ->update(['subject_id' => $existing->id]);
        // Both roster entries now describe the same member. No one left the guild.
        $source->deleteQuietly();
    }

    private function mergeTags(Guild $guild, Character $shadow, Character $target): void
    {
        $tags = DB::table('character_guild_tag')->where('guild_id', $guild->id)->where('character_id', $shadow->id);
        $target->characterGuildTags()->wherePivot('guild_id', $guild->id)->syncWithoutDetaching(
            $tags->pluck('tag_id')->mapWithKeys(fn ($id) => [$id => ['guild_id' => $guild->id]])->all()
        );
        $tags->delete();
    }

    private function moveReferences(Guild $guild, Character $shadow, Character $target): void
    {
        $events = $this->activities('event_participants', 'events', 'event_id', $guild);
        $targetEvents = (clone $events)->where('character_id', $target->id)->pluck('event_id');
        (clone $events)->where('character_id', $shadow->id)->whereIn('event_id', $targetEvents)->delete();

        foreach ([
            $events,
            $this->activities('raid_members', 'raids', 'raid_id', $guild),
            $this->activities('event_history_participants', 'event_histories', 'event_history_id', $guild),
            DB::table('guild_dkp_ledger_entries')->where('guild_id', $guild->id),
        ] as $references) {
            $references->where('character_id', $shadow->id)->update(['character_id' => $target->id]);
        }

        DB::table('guild_bank_item_grants')->where('guild_id', $guild->id)
            ->where('received_by_character_id', $shadow->id)->update(['received_by_character_id' => $target->id]);
    }

    private function activities(string $table, string $parentTable, string $parentKey, Guild $guild): Builder
    {
        return DB::table($table)->whereIn($parentKey, DB::table($parentTable)->where('guild_id', $guild->id)->select('id'));
    }

    private function describeSlot(object $slot): string
    {
        $name = $slot->slot_index === null ? 'Без ячейки' : 'Ячейка '.($slot->slot_index + 1);

        return $slot->role ? $name.' · '.$slot->role : $name;
    }

    private function attendanceChoice(EventHistory $history, Character $keep, Character $discard, Collection $before): string
    {
        $participants = $history->participants->reject(fn ($row) => (int) $row->character_id === (int) $discard->id)->values();
        $kept = $participants->firstWhere('character_id', $keep->id);
        $description = 'Коэффициент '.$kept->dkp_coefficient;
        if ($kept->dkp_points_override !== null) {
            $description .= ', вручную '.$kept->dkp_points_override.' ДКП';
        }
        if ($before->isEmpty()) {
            return $description.'. Начислений по событию нет.';
        }

        $distribute = (bool) ($history->distribute_dkp_to_participants ?? $history->titleReference?->distribute_dkp_to_participants);
        $after = $this->amounts($history, $participants, $distribute);
        $lines = [];
        foreach ($history->participants as $participant) {
            if ($participant->character_id !== null) {
                $lines[] = ($participant->character?->name ?? '#'.$participant->character_id)
                    .' (#'.$participant->character_id.'): '.($before[$participant->id] ?? 0).' → '.($after[$participant->id] ?? 0);
            }
        }

        return $description.'. ДКП участников: '.implode(', ', $lines);
    }

    private function amounts(EventHistory $history, Collection $participants, bool $distribute): array
    {
        $amounts = CalculateEventParticipantDkpPoints::resolveAll($history->dkp_base_points, $distribute, $participants->toArray());

        return $participants->pluck('id')->combine($participants->keys()->map(fn ($index) => $amounts[$index] ?? 0))->all();
    }
}
