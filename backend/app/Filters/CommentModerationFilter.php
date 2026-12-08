<?php

namespace App\Filters;

use App\Core\Filters\Filter;
use Illuminate\Database\Eloquent\Builder;

abstract class CommentModerationFilter extends Filter
{
    protected function status(string $value): Builder
    {
        return match ($value) {
            'visible' => $this->builder->withoutTrashed()->where('is_hidden', false),
            'hidden' => $this->builder->withoutTrashed()->where('is_hidden', true),
            'deleted' => $this->builder->onlyTrashed(),
            default => $this->builder,
        };
    }

    protected function search(string $value): Builder
    {
        $pattern = '%'.strtr(trim($value), ['!' => '!!', '%' => '!%', '_' => '!_']).'%';
        $nameMatches = fn (Builder $author) => $author->whereRaw("name LIKE ? ESCAPE '!'", [$pattern]);

        return $this->builder->where(function (Builder $query) use ($pattern, $nameMatches): void {
            $query->whereRaw("body LIKE ? ESCAPE '!'", [$pattern])
                ->orWhereHas('character', $nameMatches)
                ->orWhereHas('user', $nameMatches);
        });
    }
}
