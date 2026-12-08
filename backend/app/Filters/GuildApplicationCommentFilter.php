<?php

namespace App\Filters;

use Illuminate\Database\Eloquent\Builder;

class GuildApplicationCommentFilter extends CommentModerationFilter
{
    public const KEYS_TO_INT = ['application_id'];

    protected function applicationId(int $value): Builder
    {
        return $this->builder->where('guild_application_id', $value);
    }
}
