<?php

namespace App\Filters;

use App\Core\Filters\Filter;
use Domains\Guild\Enums\GuildApplicationStatus;
use Illuminate\Database\Eloquent\Builder;

class GuildApplicationFilter extends Filter
{
    /** Match the origin returned by GuildApplication::kind(), including historical decisions. */
    protected function kind(string $value): Builder
    {
        $invitation = fn (Builder $query) => $query
            ->whereIn('status', [GuildApplicationStatus::Invitation, GuildApplicationStatus::Revoked])
            ->orWhereNotNull('invited_by_character_id')
            ->orWhereNotNull('shadow_invited_by_user_id');

        if ($value === 'invitation') {
            return $this->builder->where($invitation);
        }

        // SQLite's json_array_length counts arrays only; answers are commonly keyed by question ID.
        $hasAnswers = $this->builder->getModel()->getConnection()->getDriverName() === 'sqlite'
            ? 'exists (select 1 from json_each(form_data) where json_each.key is not null)'
            : "json_type(form_data) in ('OBJECT', 'ARRAY') and json_length(form_data) > 0";

        return $this->builder
            ->whereNot($invitation)
            ->where(function (Builder $query) use ($hasAnswers) {
                $query->whereIn('status', [GuildApplicationStatus::Pending, GuildApplicationStatus::Withdrawn])
                    ->orWhereRaw($hasAnswers)
                    ->orWhere(function (Builder $decision) {
                        $decision->whereIn('status', [GuildApplicationStatus::Approved, GuildApplicationStatus::Rejected])
                            ->whereHas('character', fn (Builder $owner) => $owner
                                ->whereColumn('characters.user_id', '!=', 'guild_applications.reviewed_by'));
                    });
            });
    }

    /**
     * Фильтрация по статусу заявки.
     */
    protected function status(string $value): Builder
    {
        $trimmed = trim($value);
        if ($trimmed === '') {
            return $this->builder;
        }

        return $this->builder->where('status', $trimmed);
    }

    /**
     * Фильтрация по имени персонажа (подстрока).
     */
    protected function characterName(string $value): Builder
    {
        $trimmed = trim($value);
        if ($trimmed === '') {
            return $this->builder;
        }

        return $this->builder->whereHas('character', fn (Builder $q) => $q->where('name', 'like', '%'.$trimmed.'%'));
    }
}
