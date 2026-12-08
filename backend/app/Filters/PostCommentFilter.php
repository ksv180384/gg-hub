<?php

namespace App\Filters;

use Illuminate\Database\Eloquent\Builder;

class PostCommentFilter extends CommentModerationFilter
{
    public const KEYS_TO_INT = ['post_id'];

    protected function postId(int $value): Builder
    {
        return $this->builder->where('post_id', $value);
    }
}
