<?php

namespace Domains\Guild\Models;

use App\Core\Traits\HasFilter;
use Domains\Character\Models\Character;
use Domains\Guild\Enums\GuildApplicationStatus;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class GuildApplication extends Model
{
    use HasFilter;

    protected $fillable = [
        'guild_id',
        'character_id',
        'invited_by_character_id',
        'invited_by_character_name',
        'revoked_by_character_id',
        'form_data',
        'shadow_character_id',
        'shadow_invited_by_user_id',
        'shadow_resolutions',
        'shadow_conflicts_version',
        'status',
        'reviewed_at',
        'reviewed_by',
    ];

    protected function casts(): array
    {
        return [
            'form_data' => 'array',
            'shadow_resolutions' => 'array',
            'reviewed_at' => 'datetime',
        ];
    }

    public function kind(): ?string
    {
        $status = GuildApplicationStatus::tryFrom($this->status ?? '');
        if (
            in_array($status, [GuildApplicationStatus::Invitation, GuildApplicationStatus::Revoked], true)
            || $this->invited_by_character_id !== null
            || $this->shadow_invited_by_user_id !== null
        ) {
            return 'invitation';
        }

        if (
            in_array($status, [GuildApplicationStatus::Pending, GuildApplicationStatus::Withdrawn], true)
            || ! empty($this->form_data)
        ) {
            return 'application';
        }

        $ownerId = $this->relationLoaded('character') ? $this->character?->user_id : null;
        if (
            in_array($status, [GuildApplicationStatus::Approved, GuildApplicationStatus::Rejected], true)
            && $this->reviewed_by !== null
            && $ownerId !== null
            && (int) $this->reviewed_by !== (int) $ownerId
        ) {
            return 'application';
        }

        return null;
    }

    public function guild(): BelongsTo
    {
        return $this->belongsTo(Guild::class);
    }

    public function character(): BelongsTo
    {
        return $this->belongsTo(Character::class);
    }

    /** Персонаж-участник гильдии, от имени которого отправлено приглашение (с правом приглашения). */
    public function invitedByCharacter(): BelongsTo
    {
        return $this->belongsTo(Character::class, 'invited_by_character_id');
    }

    /** Персонаж-участник гильдии, от имени которого отозвано приглашение. */
    public function revokedByCharacter(): BelongsTo
    {
        return $this->belongsTo(Character::class, 'revoked_by_character_id');
    }

    public function comments(): HasMany
    {
        return $this->hasMany(GuildApplicationComment::class, 'guild_application_id')->orderBy('created_at');
    }

    public function votes(): HasMany
    {
        return $this->hasMany(GuildApplicationVote::class, 'guild_application_id');
    }
}
