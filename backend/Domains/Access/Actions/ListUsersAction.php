<?php

namespace Domains\Access\Actions;

use Domains\User\Models\User;
use Illuminate\Database\Eloquent\Collection;

class ListUsersAction
{
    /**
     * @return Collection<int, User>
     */
    public function __invoke(): Collection
    {
        return User::query()
            ->withCount('characters')
            ->with('roles', 'directPermissions')
            ->orderBy('name')
            ->get();
    }
}
