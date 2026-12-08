<?php

namespace Domains\Access\Actions;

use Domains\User\Models\User;

class GetUserAction
{
    public function __invoke(User $user): User
    {
        return $user->load([
            'roles',
            'directPermissions',
            'characters' => fn ($q) => $q->with(['game', 'server', 'guildMember.guild']),
        ]);
    }
}
