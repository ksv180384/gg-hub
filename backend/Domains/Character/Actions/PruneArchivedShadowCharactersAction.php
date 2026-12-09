<?php

namespace Domains\Character\Actions;

use Domains\Character\Models\Character;
use Domains\ConstantParty\Models\ConstantParty;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

final class PruneArchivedShadowCharactersAction
{
    // These records belong to the community. Deleting a character must never cascade into them.
    private const REFERENCES = [
        'guilds' => ['leader_character_id'],
        'guild_members' => ['character_id'],
        'guild_shadow_claims' => ['character_id', 'target_character_id'],
        'guild_applications' => ['character_id', 'shadow_character_id', 'invited_by_character_id', 'revoked_by_character_id'],
        'guild_application_comments' => ['character_id'],
        'guild_bank_item_grants' => ['received_by_character_id', 'granted_by_character_id'],
        'guild_dkp_ledger_entries' => ['character_id', 'shadow_character_id'],
        'guild_auction_lots' => ['current_bid_character_id'],
        'guild_auction_bids' => ['character_id'],
        'events' => ['created_by_character_id'],
        'event_participants' => ['character_id'],
        'event_history_participants' => ['character_id'],
        'raids' => ['leader_character_id'],
        'raid_members' => ['character_id'],
        'raid_applications' => ['character_id'],
        'posts' => ['character_id'],
        'post_comments' => ['character_id'],
        'guild_polls' => ['created_by_character_id'],
        'guild_poll_votes' => ['character_id'],
        'constant_parties' => ['leader_character_id'],
        'constant_party_chat_message_receipts' => ['character_id'],
    ];

    private const PARTY_REFERENCES = [
        'constant_party_members' => ['character_id'],
        'constant_party_former_members' => ['character_id'],
        'constant_party_invitations' => ['invited_character_id', 'invited_by_character_id'],
        'constant_party_chat_messages' => ['character_id'],
        'constant_party_storage_items' => ['created_by_character_id', 'updated_by_character_id'],
        'constant_party_storage_item_grants' => ['received_by_character_id', 'granted_by_character_id'],
        'constant_party_storage_logs' => ['actor_character_id', 'recipient_character_id', 'metadata->shadow_character_id'],
    ];

    /** Capture affected shadows before party history disappears through cascading deletes. */
    public function archivedIdsForParty(ConstantParty $party): array
    {
        return DB::table('characters')->whereNull('user_id')->whereNotNull('shadow_archived_at')
            ->where(function (Builder $query) use ($party): void {
                $query->where('shadow_party_id', $party->id);
                foreach (self::PARTY_REFERENCES as $table => $columns) {
                    $query->orWhereExists($this->references($table, $columns)->where('constant_party_id', $party->id));
                }
                $query->orWhereExists($this->references('constant_party_claim_links', ['character_id'])
                    ->where('constant_party_id', $party->id));
                $query->orWhereExists($this->references('constant_party_chat_message_receipts', ['character_id'])
                    ->join('constant_party_chat_messages as message', 'message.id', '=', 'constant_party_chat_message_receipts.message_id')
                    ->where('message.constant_party_id', $party->id));
            })->pluck('id')->all();
    }

    /** @param list<int>|null $characterIds */
    public function __invoke(?array $characterIds = null, bool $dryRun = false): int
    {
        $archived = DB::table('characters')->whereNull('user_id')->whereNotNull('shadow_archived_at');
        if ($characterIds !== null) {
            $archived->whereIntegerInRaw('id', $characterIds);
        }

        $count = 0;
        $archived->select('id')->chunkById(500, function (Collection $rows) use ($archived, $dryRun, &$count): void {
            $count += DB::transaction(function () use ($rows, $archived, $dryRun): int {
                $batch = (clone $archived)->whereIntegerInRaw('id', $rows->pluck('id'));
                if (! $dryRun) {
                    $batch->lockForUpdate();
                }
                $ids = $this->withoutReferences($batch)->pluck('id')->all();
                if ($ids === []) {
                    return 0;
                }

                $ids = $this->withoutActivitySnapshots($ids);
                if ($dryRun || $ids === []) {
                    return count($ids);
                }

                // Temporary DKP accounts have no foreign key. Player accounts use a separate user_id.
                DB::table('guild_user_dkp_balances')->whereNull('user_id')->whereIntegerInRaw('shadow_character_id', $ids)->delete();
                DB::table('constant_party_claim_links')->whereNull('claimed_at')->whereIntegerInRaw('character_id', $ids)->delete();

                return DB::table('characters')->whereIntegerInRaw('id', $ids)->delete();
            }, 3);
        });

        return $count;
    }

    private function withoutReferences(Builder $batch): Builder
    {
        foreach (self::REFERENCES + self::PARTY_REFERENCES as $table => $columns) {
            $batch->whereNotExists($this->references($table, $columns));
        }

        return $batch
            ->whereNotExists(fn (Builder $q) => $q->selectRaw('1')->from('characters as source')
                ->whereColumn('source.merged_into_character_id', 'characters.id'))
            ->whereNotExists(fn (Builder $q) => $q->selectRaw('1')->from('constant_party_claim_links')
                ->whereColumn('character_id', 'characters.id')->where('expires_at', '>', now()))
            ->whereNotExists(fn (Builder $q) => $q->selectRaw('1')->from('guild_activity_logs')
                ->where('subject_type', (new Character)->getMorphClass())->whereColumn('subject_id', 'characters.id'));
    }

    private function references(string $table, array $columns): Builder
    {
        return DB::table($table)->selectRaw('1')->where(function (Builder $query) use ($table, $columns): void {
            foreach ($columns as $column) {
                $query->orWhereColumn($table.'.'.$column, 'characters.id');
            }
        });
    }

    /** @param list<int> $ids */
    private function withoutActivitySnapshots(array $ids): array
    {
        $unreferenced = array_fill_keys($ids, true);
        $logs = DB::table('guild_activity_logs')->select('id', 'old_values', 'new_values', 'metadata')
            ->where(fn (Builder $q) => $q->whereNotNull('old_values')->orWhereNotNull('new_values')->orWhereNotNull('metadata'));
        foreach ($logs->lazyById(500) as $log) {
            foreach ([$log->old_values, $log->new_values, $log->metadata] as $json) {
                if ($json !== null) {
                    $snapshot = json_decode($json, true, flags: JSON_THROW_ON_ERROR);
                    if (is_array($snapshot)) {
                        $this->excludeSnapshotReferences($snapshot, $unreferenced);
                    }
                }
            }
            if ($unreferenced === []) {
                break;
            }
        }

        return array_keys($unreferenced);
    }

    private function excludeSnapshotReferences(array $snapshot, array &$unreferenced): void
    {
        foreach ($snapshot as $key => $value) {
            if ($key === 'slots' && is_array($value)) {
                // Raid composition snapshots use character IDs as keys and slot positions as values.
                $unreferenced = array_diff_key($unreferenced, $value);
            } elseif (is_array($value)) {
                $this->excludeSnapshotReferences($value, $unreferenced);
            } elseif (($key === 'character_id' || str_ends_with((string) $key, '_character_id')) && is_numeric($value)) {
                unset($unreferenced[(int) $value]);
            }
        }
    }
}
