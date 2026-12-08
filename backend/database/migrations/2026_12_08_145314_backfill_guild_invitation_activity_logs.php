<?php

use Carbon\CarbonImmutable;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $reviewers = DB::table('guild_applications')
            ->where('status', 'approved')
            ->whereNotNull('reviewed_by')
            ->where(fn (Builder $query) => $query->whereNotNull('invited_by_character_id')
                ->orWhereNotNull('invited_by_character_name'))
            ->distinct()->select('guild_id', 'reviewed_by')
            ->orderBy('guild_id')->orderBy('reviewed_by')->cursor();

        foreach ($reviewers as $reviewer) {
            $this->restoreJoins($reviewer->guild_id, $reviewer->reviewed_by);
        }
    }

    private function restoreJoins(int $guildId, int $reviewerId): void
    {
        $approvals = DB::table('guild_applications as a')
            ->join('characters as target', 'target.id', '=', 'a.character_id')
            ->leftJoin('characters as inviter', 'inviter.id', '=', 'a.invited_by_character_id')
            ->leftJoin('guild_shadow_claims as claim', function (JoinClause $join): void {
                $join->on('claim.character_id', '=', 'a.shadow_character_id')
                    ->on('claim.target_character_id', '=', 'a.character_id')
                    ->on('claim.guild_id', '=', 'a.guild_id')
                    ->on('claim.user_id', '=', 'a.reviewed_by')
                    ->on('claim.claimed_at', '>=', 'a.created_at')
                    ->on('claim.claimed_at', '<=', 'a.reviewed_at');
            })
            ->where('a.guild_id', $guildId)->where('a.reviewed_by', $reviewerId)
            ->where('a.status', 'approved')->whereNotNull('a.reviewed_at')
            ->select([
                'a.id', 'a.guild_id', 'a.character_id', 'a.shadow_character_id', 'a.reviewed_by',
                'a.created_at', 'a.reviewed_at', 'a.invited_by_character_id', 'a.invited_by_character_name',
                'target.name as target_name', 'inviter.name as current_inviter_name', 'claim.source as claim_source',
            ])
            ->lazyById(200, 'a.id', 'id');

        // Both directions must be unique, including competing ordinary applications.
        $matches = [];
        foreach ($approvals as $approval) {
            $entries = $this->membershipEvents($approval);
            foreach ($entries as $entry) {
                if ($entries->count() !== 1 || array_key_exists($entry->id, $matches)) {
                    $matches[$entry->id] = null;
                } else {
                    $matches[$entry->id] = [$entry, $approval];
                }
            }
        }

        foreach (array_filter($matches) as [$entry, $approval]) {
            $name = $approval->invited_by_character_name ?? $approval->current_inviter_name;
            $metadata = json_decode($entry->metadata ?? '{}', true, flags: JSON_THROW_ON_ERROR);
            $knownInviter = $metadata['invited_by_character_id'] ?? null;
            if (blank($name) || filled($metadata['invited_by_character_name'] ?? null)) {
                continue;
            }
            if ($knownInviter !== null && $approval->invited_by_character_id !== null
                && (int) $knownInviter !== (int) $approval->invited_by_character_id) {
                continue;
            }

            $metadata['invited_by_character_id'] = $knownInviter ?? $approval->invited_by_character_id;
            $metadata['invited_by_character_name'] = $name;
            DB::table('guild_activity_logs')->where('id', $entry->id)
                ->where('action', $entry->action)->where('metadata', $entry->metadata)
                ->update([
                    'action' => 'member.joined',
                    'description' => "Персонаж «{$entry->subject_name}» вступил в гильдию по приглашению.",
                    'metadata' => json_encode($metadata, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
                ]);
        }
    }

    /** @return Collection<int, stdClass> */
    private function membershipEvents(stdClass $approval): Collection
    {
        if ($approval->claim_source === 'link') {
            return collect();
        }

        $events = DB::table('guild_activity_logs as log')
            ->leftJoin('guild_members as member', 'member.id', '=', 'log.subject_id')
            ->where('log.guild_id', $approval->guild_id)->where('log.actor_user_id', $approval->reviewed_by)
            ->where('log.category', 'members')->where('log.subject_type', 'Domains\\Guild\\Models\\GuildMember')
            ->whereNotNull('log.subject_id')->whereNotNull('log.subject_name')
            ->where('log.created_at', '<=', $approval->reviewed_at)
            ->where('log.created_at', '>=', $approval->created_at)
            ->select('log.id', 'log.action', 'log.subject_name', 'log.metadata', 'member.id as membership_id');

        if ($approval->claim_source === 'invitation') {
            return $events->whereIn('log.action', ['member.updated', 'member.role_changed', 'member.joined'])
                ->where('log.old_values->character_id', (int) $approval->shadow_character_id)
                ->where('log.new_values->character_id', (int) $approval->character_id)
                ->get();
        }

        // The membership creation and approval timestamp are consecutive writes in the admission action.
        return $events->where('log.action', 'member.joined')
            ->where('log.created_at', '>=', CarbonImmutable::parse($approval->reviewed_at)->subSeconds(5))
            ->where(function (Builder $query) use ($approval): void {
                $query->where(fn (Builder $member) => $member->where('member.guild_id', $approval->guild_id)
                    ->where('member.character_id', $approval->character_id))
                    ->orWhere(fn (Builder $departed) => $departed->whereNull('member.id')
                        ->where('log.subject_name', $approval->target_name));
            })
            ->get()
            ->filter(fn (stdClass $entry): bool => $entry->membership_id !== null || $entry->subject_name === $approval->target_name);
    }

    public function down(): void
    {
        // Keep historical attributions when rolling back. Their source invitations can expire.
    }
};
