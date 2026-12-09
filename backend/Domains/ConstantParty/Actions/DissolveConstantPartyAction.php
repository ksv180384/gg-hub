<?php

namespace Domains\ConstantParty\Actions;

use Domains\Character\Actions\PruneArchivedShadowCharactersAction;
use Domains\Character\Models\Character;
use Domains\ConstantParty\Models\ConstantParty;
use Domains\ConstantParty\Models\ConstantPartyMember;
use Domains\Notification\Models\Notification;
use Illuminate\Support\Facades\DB;

class DissolveConstantPartyAction
{
    public function __construct(
        private PruneArchivedShadowCharactersAction $pruneArchivedShadows,
        private PartyShadowClaimAction $shadowClaims,
    ) {}

    public function __invoke(ConstantParty $party, ConstantPartyMember $leader): void
    {
        $leader->loadMissing('character');

        DB::transaction(function () use ($party, $leader): void {
            /** @var ConstantParty $lockedParty */
            $lockedParty = ConstantParty::query()
                ->whereKey($party->id)
                ->lockForUpdate()
                ->firstOrFail();

            $lockedLeader = ConstantPartyMember::query()
                ->whereKey($leader->id)
                ->where('constant_party_id', $lockedParty->id)
                ->where('role', ConstantPartyMember::ROLE_LEADER)
                ->with('character')
                ->lockForUpdate()
                ->first();

            if (! $lockedLeader) {
                abort(403);
            }

            $recipientUserIds = ConstantPartyMember::query()
                ->join('characters', 'characters.id', '=', 'constant_party_members.character_id')
                ->where('constant_party_members.constant_party_id', $lockedParty->id)
                ->whereNotNull('characters.user_id')
                ->distinct()
                ->pluck('characters.user_id');

            $message = "КП «{$lockedParty->name}» распущена. "
                ."Инициатор: {$lockedLeader->character->name}. "
                .'Хранилище, история выдач, чат, приглашения и логи КП удалены без возможности восстановления.';

            foreach ($recipientUserIds as $userId) {
                Notification::query()->create([
                    'user_id' => $userId,
                    'message' => $message,
                    'link' => '/my-constant-parties',
                ]);
            }

            $shadows = Character::query()->where('shadow_party_id', $party->id)
                ->whereNull('user_id')->whereNull('shadow_archived_at')->orderBy('id')->lockForUpdate()->get();
            foreach ($shadows as $shadow) {
                $this->shadowClaims->releaseOwnership($lockedParty, $shadow);
            }
            $archivedIds = $this->pruneArchivedShadows->archivedIdsForParty($lockedParty);
            $lockedParty->forceDelete();
            ($this->pruneArchivedShadows)($archivedIds);
        }, 3);
    }
}
