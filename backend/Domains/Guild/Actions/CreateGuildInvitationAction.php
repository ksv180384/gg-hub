<?php

namespace Domains\Guild\Actions;

use Domains\Character\Models\Character;
use Domains\Guild\Models\Guild;
use Domains\Guild\Models\GuildApplication;
use Domains\User\Models\User;

class CreateGuildInvitationAction
{
    public function __construct(
        private GetUserGuildPermissionSlugsAction $permissions,
        private MatchShadowGuildMemberAction $match,
        private ShadowClaimLinkAction $links,
    ) {}

    public function __invoke(
        Guild $guild,
        int $characterId,
        int $invitedByCharacterId,
        ?int $shadowId = null,
        ?User $officer = null,
        array $selection = [],
    ): GuildApplication {
        $resolutions = [];
        $version = null;
        if ($shadowId !== null) {
            abort_unless($officer && ($this->permissions)($officer, $guild)->contains('link-shadow-members'), 403);
            $target = Character::findOrFail($characterId);
            $shadow = $this->match->selected($guild, $target, $shadowId);
            $review = $this->links->review($guild, $shadow, $target);
            $resolutions = $this->links->confirmReview($review, $selection);
            $version = $review['conflicts_version'];
        }

        return GuildApplication::create([
            'shadow_character_id' => $shadowId,
            'shadow_resolutions' => $resolutions,
            'shadow_conflicts_version' => $version,
            'shadow_invited_by_user_id' => $shadowId ? $officer->id : null,
            'guild_id' => $guild->id,
            'character_id' => $characterId,
            'invited_by_character_id' => $invitedByCharacterId,
            'invited_by_character_name' => Character::query()->whereKey($invitedByCharacterId)->value('name'),
            'form_data' => [],
            'status' => 'invitation',
        ]);
    }
}
