<?php

namespace Domains\GuildDkp\Models;

use Domains\Guild\Models\Guild;
use Domains\User\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Счёт игрока или теневого персонажа в гильдии.
 *
 * У аккаунта один общий счёт в гильдии. У каждого теневого персонажа отдельный счёт.
 * Значение balance обновляется при каждой записи
 * в {@see GuildDkpLedgerEntry} в той же транзакции; допускается отрицательный остаток
 * (например, после выдачи предмета с подтверждением ухода в минус). Если у пользователя
 * несколько персонажей в гильдии, баланс общий для всех них.
 *
 * @property int $id Уникальный идентификатор строки баланса.
 * @property int $guild_id Гильдия, в которой ведётся учёт ДКП.
 * @property int|null $user_id Владелец обычного счёта.
 * @property int|null $shadow_character_id Идентификатор временного счёта.
 * @property int|null $transferred_to_user_id Получатель остатка после закрытия временного счёта.
 * @property int $balance Текущее количество ДКП; может быть меньше нуля.
 * @property Carbon|null $created_at Дата первого появления баланса у пользователя в гильдии.
 * @property Carbon|null $updated_at Дата последнего изменения balance.
 * @property-read Guild $guild Гильдия, к которой относится баланс.
 * @property-read User|null $user Пользователь, чей остаток ДКП хранится в этой строке.
 */
class GuildUserDkpBalance extends Model
{
    protected $fillable = [
        'guild_id',
        'user_id',
        'shadow_character_id',
        'transferred_to_user_id',
        'balance',
    ];

    /** @return array<string, int> */
    public static function ownerKey(?int $userId, ?int $characterId): array
    {
        if ($userId !== null) {
            return ['user_id' => $userId];
        }

        if ($characterId === null) {
            throw new \LogicException('Для временного счёта нужен персонаж.');
        }

        return ['shadow_character_id' => $characterId];
    }

    public static function forOwner(int $guildId, ?int $userId, ?int $characterId): Builder
    {
        return static::query()->where('guild_id', $guildId)->where(static::ownerKey($userId, $characterId));
    }

    protected function casts(): array
    {
        return [
            'balance' => 'integer',
        ];
    }

    /** Гильдия, в рамках которой действует этот остаток ДКП. */
    public function guild(): BelongsTo
    {
        return $this->belongsTo(Guild::class);
    }

    /** Пользователь, для которого агрегирован баланс по всем его персонажам в гильдии. */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
