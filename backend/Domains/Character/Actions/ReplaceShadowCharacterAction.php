<?php

namespace Domains\Character\Actions;

use Domains\Character\Models\Character;
use Domains\Event\Models\EventHistory;
use Domains\Guild\Models\Guild;
use Domains\GuildDkp\Actions\SyncEventHistoryDkpLedgerAction;
use Domains\GuildDkp\Actions\TransferShadowDkpAction;
use Domains\GuildDkp\Enums\GuildDkpLedgerSource;
use Illuminate\Support\Facades\DB;
use LogicException;

final class ReplaceShadowCharacterAction
{
    public function __construct(
        private TransferShadowDkpAction $transferDkp,
        private SyncEventHistoryDkpLedgerAction $syncDkp,
    ) {}

    /** Called inside the confirmation transaction, after reconciling active and former memberships. */
    public function __invoke(Character $shadow, Character $target): void
    {
        if ($shadow->user_id !== null || $target->user_id === null || $shadow->is($target)
            || $shadow->guildMember()->exists() || $shadow->constantPartyMemberships()->exists()
            || DB::table('guilds')->where('leader_character_id', $shadow->id)->exists()
            || DB::table('constant_parties')->where('leader_character_id', $shadow->id)->exists()) {
            throw new LogicException('Карточка ещё принадлежит игроку или состоит в активном составе.');
        }

        // A former guild shadow may now be claimed through its party.
        $accounts = DB::table('guild_user_dkp_balances')->where('shadow_character_id', $shadow->id)
            ->whereNull('transferred_to_user_id')->select('guild_id');
        foreach (Guild::withTrashed()->whereIn('id', $accounts)->orderBy('id')->lockForUpdate()->get() as $guild) {
            ($this->transferDkp)($guild, $shadow, $target->user_id);
        }

        $this->moveAttendance($shadow, $target);
        foreach ([
            'event_participants' => 'event_id',
            'raid_members' => 'raid_id',
            'raid_applications' => 'raid_id',
            'guild_poll_votes' => 'poll_id',
            'constant_party_chat_message_receipts' => 'message_id',
        ] as $table => $parent) {
            $source = DB::table($table)->where('character_id', $shadow->id);
            $parents = (clone $source)->pluck($parent);
            if ($parents->isNotEmpty()) {
                $overlap = DB::table($table)->where('character_id', $target->id)->whereIn($parent, $parents)->pluck($parent);
                (clone $source)->whereIn($parent, $overlap)->delete();
                $source->update(['character_id' => $target->id]);
            }
        }

        foreach ([
            'guild_bank_item_grants' => ['received_by_character_id', 'granted_by_character_id'],
            'guild_dkp_ledger_entries' => ['character_id'],
            'constant_party_storage_item_grants' => ['received_by_character_id', 'granted_by_character_id'],
            'constant_party_storage_items' => ['created_by_character_id', 'updated_by_character_id'],
            'constant_party_storage_logs' => ['actor_character_id', 'recipient_character_id'],
            'constant_party_chat_messages' => ['character_id'],
            'constant_party_invitations' => ['invited_character_id', 'invited_by_character_id'],
            'guild_applications' => ['character_id', 'invited_by_character_id', 'revoked_by_character_id'],
            'guild_application_comments' => ['character_id'],
            'guild_auction_lots' => ['current_bid_character_id'],
            'guild_auction_bids' => ['character_id'],
            'guild_polls' => ['created_by_character_id'],
            'events' => ['created_by_character_id'],
            'raids' => ['leader_character_id'],
            'posts' => ['character_id'],
            'post_comments' => ['character_id'],
        ] as $table => $columns) {
            foreach ($columns as $column) {
                DB::table($table)->where($column, $shadow->id)->update([$column => $target->id]);
            }
        }

        DB::table('guild_activity_logs')->where('subject_type', $shadow->getMorphClass())
            ->where('subject_id', $shadow->id)->update(['subject_id' => $target->id]);
        DB::table('constant_party_claim_links')->where('character_id', $shadow->id)->whereNull('claimed_at')->delete();
        $shadow->delete();
    }

    private function moveAttendance(Character $shadow, Character $target): void
    {
        $source = DB::table('event_history_participants')->where('character_id', $shadow->id);
        $overlap = DB::table('event_history_participants')->where('character_id', $target->id)
            ->whereIn('event_history_id', (clone $source)->select('event_history_id'))->pluck('event_history_id');
        (clone $source)->whereIn('event_history_id', $overlap)->delete();
        $source->update(['character_id' => $target->id]);

        $scored = DB::table('guild_dkp_ledger_entries')->whereIn('event_history_id', $overlap)
            ->where('source', GuildDkpLedgerSource::Event->value)->select('event_history_id');
        foreach (EventHistory::query()->whereIn('id', $scored)->lockForUpdate()->get() as $history) {
            ($this->syncDkp)($history, true);
        }
    }
}
