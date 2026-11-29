<?php

namespace Domains\Guild\Actions;

use Domains\Character\Models\Character;
use Domains\Guild\Models\Guild;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Validation\ValidationException;

final class MatchShadowGuildMemberAction
{
    public function candidates(Guild $guild, Character $target): Builder
    {
        return Character::query()->activeShadowsIn($guild->id)
            ->where('game_id', $target->game_id)
            ->where('server_id', $target->server_id)
            ->matchingName($target->name);
    }

    public function selected(Guild $guild, Character $target, int $id): Character
    {
        $shadow = $this->candidates($guild, $target)->lockForUpdate()->find($id);
        if (! $shadow || $target->user_id === null || (int) $target->server_id !== (int) $guild->server_id) {
            throw ValidationException::withMessages(['shadow_character_id' => 'Выбранная карточка больше не подходит этому персонажу.']);
        }

        return $shadow;
    }
}
