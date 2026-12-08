<?php

namespace Domains\Guild\Actions;

use App\Actions\Notification\SendGuildDiscordNotificationAction;
use App\Services\Notifications\GuildLinkBuilder;
use Domains\Character\Models\Character;
use Domains\Game\Models\Server;
use Domains\Guild\Models\Guild;
use Domains\Guild\Models\GuildApplication;
use Domains\Guild\Models\GuildMember;
use Domains\User\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ApproveGuildApplicationAction
{
    public function __construct(
        private SendGuildDiscordNotificationAction $notifyDiscord,
        private GuildLinkBuilder $linkBuilder,
        private GetUserGuildPermissionSlugsAction $permissions,
        private MatchShadowGuildMemberAction $match,
        private ShadowClaimLinkAction $links,
        private MergeShadowGuildCharacterAction $merge,
        private ShadowClaimService $claims,
    ) {}

    public function __invoke(User $reviewer, Guild $guild, GuildApplication $application, array $selection = []): GuildApplication
    {
        return DB::transaction(function () use ($reviewer, $guild, $application, $selection) {
            $guild = Guild::query()->lockForUpdate()->findOrFail($guild->id);
            $application = $guild->applications()->lockForUpdate()->findOrFail($application->id);
            $shadowId = $selection['shadow_character_id'] ?? null;
            if ($shadowId) {
                $server = Server::query()->lockForUpdate()->findOrFail($guild->server_id);
                abort_if($server->is_merging || ! $server->is_active, 409, 'Сервер временно недоступен для привязки.');
            }
            $target = Character::query()->lockForUpdate()->findOrFail($application->character_id);
            $invitation = $application->status === 'invitation';
            $acceptedInvitation = $invitation ? $application : null;
            if ($invitation && (int) $target->user_id !== (int) $reviewer->id) {
                throw ValidationException::withMessages(['application' => 'Принять приглашение может только владелец персонажа.']);
            }
            if (! $invitation && $application->status !== 'pending') {
                throw ValidationException::withMessages(['application' => 'Заявку уже рассмотрели.']);
            }
            if (! $target->user_id || (int) $target->server_id !== (int) $guild->server_id || $target->guildMember()->exists()) {
                throw ValidationException::withMessages(['application' => 'Проверьте сервер персонажа и его текущее членство в гильдии.']);
            }

            if ($shadowId) {
                if ((int) $application->shadow_character_id !== (int) $shadowId) {
                    throw ValidationException::withMessages(['shadow_character_id' => 'Обе стороны должны подтвердить одну и ту же карточку.']);
                }
                $officer = $invitation ? User::find($application->shadow_invited_by_user_id) : $reviewer;
                abort_if($reviewer->isBanned() || $target->user->isBanned(), 403);
                abort_unless($officer && ! $officer->isBanned() && ($this->permissions)($officer, $guild)->contains('link-shadow-members'), 403);
                $shadow = $this->match->selected($guild, $target, (int) $shadowId);
                $review = $this->links->review($guild, $shadow, $target);
                $choices = $this->links->confirmReview($review, $invitation ? [
                    'conflicts_version' => $application->shadow_conflicts_version,
                    'resolutions' => $application->shadow_resolutions ?? [],
                ] : $selection);
                ($this->merge)($guild, $shadow, $target, $choices, $acceptedInvitation);
                $this->claims->complete($guild, $shadow, $target, $officer->id, $target->user_id, $invitation ? 'invitation' : 'application');
            } else {
                $defaultRoleId = $guild->roles()->where('slug', 'novice')->value('id')
                    ?? $guild->roles()->where('slug', '!=', 'leader')->orderBy('priority')->value('id');

                $member = new GuildMember([
                    'guild_id' => $guild->id,
                    'character_id' => $target->id,
                    'guild_role_id' => $defaultRoleId,
                    'joined_at' => now(),
                ]);
                $member->acceptedInvitation = $acceptedInvitation;
                $member->save();
            }

            $application->update([
                'status' => 'approved',
                'reviewed_at' => now(),
                'reviewed_by' => $reviewer->id,
            ]);

            $url = $this->linkBuilder->rosterUrl($guild);
            DB::afterCommit(fn () => ($this->notifyDiscord)(
                $guild,
                'discord_notify_member_joined',
                "В гильдию вступил новый участник.\n{$url}",
            ));

            return $application;
        }, 3);
    }
}
