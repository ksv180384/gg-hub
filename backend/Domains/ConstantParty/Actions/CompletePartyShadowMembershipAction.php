<?php

namespace Domains\ConstantParty\Actions;

use Domains\Character\Models\Character;
use Domains\ConstantParty\Models\ConstantParty;
use Domains\ConstantParty\Models\ConstantPartyFormerMember;
use Domains\ConstantParty\Models\ConstantPartyInvitation;
use Domains\ConstantParty\Models\ConstantPartyMember;
use Domains\ConstantParty\Models\ConstantPartyStorageLog;

final class CompletePartyShadowMembershipAction
{
    public function __construct(private RecordConstantPartyMembershipLogAction $log) {}

    /** Called within the owning guild or party claim transaction. */
    public function __invoke(Character $shadow, Character $target, int $issuerId): void
    {
        $members = $shadow->constantPartyMemberships()->orderBy('constant_party_id')->lockForUpdate()->get();
        $this->mergeFormerMemberships($shadow, $target);
        foreach ($members as $member) {
            $party = ConstantParty::query()->lockForUpdate()->findOrFail($member->constant_party_id);
            $this->completeInParty($party, $member, $shadow, $target, $issuerId);
        }
    }

    private function completeInParty(
        ConstantParty $party,
        ConstantPartyMember $member,
        Character $shadow,
        Character $target,
        int $issuerId,
    ): void {
        $existing = $party->members()->where('character_id', $target->id)->lockForUpdate()->first();
        if ($existing) {
            $existing->update(['joined_at' => $member->joined_at ?? $existing->joined_at]);
            // Consolidating two rows does not represent a departure.
            ConstantPartyMember::query()->whereKey($member->id)->delete();
        } else {
            $member->update([
                'character_id' => $target->id,
                'role' => ConstantPartyMember::ROLE_MEMBER,
                'can_manage_storage' => false,
            ]);
        }
        $party->invitations()->where('invited_character_id', $target->id)
            ->where('status', ConstantPartyInvitation::STATUS_PENDING)
            ->update(['status' => ConstantPartyInvitation::STATUS_REVOKED, 'responded_at' => now()]);
        ($this->log)($party, ConstantPartyStorageLog::ACTION_SHADOW_CLAIMED, $target->id, $target->id, [
            'shadow_character_id' => $shadow->id,
            'shadow_name' => $shadow->name,
            'issued_by' => $issuerId,
        ]);
    }

    private function mergeFormerMemberships(Character $shadow, Character $target): void
    {
        $former = ConstantPartyFormerMember::query()->where('character_id', $shadow->id)
            ->orderBy('constant_party_id')->lockForUpdate()->get();
        foreach ($former as $row) {
            $existing = ConstantPartyFormerMember::query()->where('character_id', $target->id)
                ->where('constant_party_id', $row->constant_party_id)->lockForUpdate()->first();
            if (! $existing) {
                $row->update(['character_id' => $target->id]);

                continue;
            }
            if ($row->left_at->gt($existing->left_at)) {
                $existing->update($row->only(['joined_at', 'left_at']));
            }
            $row->delete();
        }
    }
}
