<?php

namespace App\Filters;

use App\Core\Filters\Filter;
use Domains\Guild\Enums\GuildApplicationStatus;
use Illuminate\Database\Eloquent\Builder;

class UserGuildApplicationFilter extends Filter
{
    public function apply(Builder $builder): Builder
    {
        return match ($this->request->input('state')) {
            'active' => $builder->whereIn('status', GuildApplicationStatus::activeValues()),
            'closed' => $builder->whereIn('status', [
                GuildApplicationStatus::Approved->value,
                GuildApplicationStatus::Rejected->value,
                GuildApplicationStatus::Revoked->value,
                GuildApplicationStatus::Withdrawn->value,
            ]),
            default => $builder,
        };
    }
}
