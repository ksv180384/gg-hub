<?php

namespace App\Filters;

use App\Core\Filters\Filter;
use Illuminate\Database\Eloquent\Builder;

final class GuildRosterFilter extends Filter
{
    protected function accountStatus(string $status): Builder
    {
        return $this->builder->whereHas('character', fn (Builder $character) => $status === 'shadow'
            ? $character->whereNull('user_id')
            : $character->whereNotNull('user_id'));
    }
}
