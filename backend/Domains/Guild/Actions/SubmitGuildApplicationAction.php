<?php

namespace Domains\Guild\Actions;

use App\Actions\Notification\SendGuildDiscordNotificationAction;
use App\Services\Notifications\GuildLinkBuilder;
use Domains\Character\Models\Character;
use Domains\Guild\Models\Guild;
use Domains\Guild\Models\GuildApplication;

class SubmitGuildApplicationAction
{
    public function __construct(
        private SendGuildDiscordNotificationAction $sendGuildDiscordNotificationAction,
        private GuildLinkBuilder $linkBuilder,
        private MatchShadowGuildMemberAction $match,
    ) {}

    public function __invoke(Guild $guild, int $characterId, array $formData, ?int $shadowId = null): GuildApplication
    {
        if ($shadowId !== null) {
            $this->match->selected($guild, Character::findOrFail($characterId), $shadowId);
        }
        $application = GuildApplication::create([
            'shadow_character_id' => $shadowId,
            'guild_id' => $guild->id,
            'character_id' => $characterId,
            'form_data' => $formData,
            'status' => 'pending',
        ]);

        $url = $this->linkBuilder->applicationUrl($guild, (int) $application->id);
        $message = "Новая заявка на вступление в гильдию.\n{$url}";
        ($this->sendGuildDiscordNotificationAction)(
            $guild,
            'discord_notify_application_new',
            $message,
        );

        return $application;
    }
}
