<?php

namespace Domains\Guild\Actions;

use App\Core\Filters\Filter;
use Domains\Guild\Models\GuildApplication;
use Domains\User\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;

class ListUserGuildApplicationsAction
{
    public function __invoke(User $user, Filter $filter, int $perPage = 20): LengthAwarePaginator
    {
        return GuildApplication::query()
            ->whereHas('character', fn ($q) => $q->where('user_id', $user->id))
            ->filter($filter)
            ->with(['guild', 'character.gameClasses', 'character.game', 'invitedByCharacter', 'revokedByCharacter'])
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate($perPage);
    }
}
