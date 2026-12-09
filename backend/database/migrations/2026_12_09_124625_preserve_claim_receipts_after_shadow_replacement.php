<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const SOURCES = [
        'guild_shadow_claims' => 'character_id',
        'constant_party_claim_links' => 'character_id',
        'guild_applications' => 'shadow_character_id',
    ];

    public function up(): void
    {
        foreach (self::SOURCES as $name => $column) {
            foreach ($this->sourceConstraints($name, $column) as $key) {
                Schema::table($name, fn (Blueprint $table) => $table->dropForeign($key['name'] ?? $key['columns']));
            }
        }
    }

    public function down(): void
    {
        foreach (self::SOURCES as $name => $column) {
            if (DB::table($name)->whereNotIn($column, DB::table('characters')->select('id'))->exists()) {
                throw new RuntimeException('Откат невозможен: сохранены подтверждения привязки удалённых карточек.');
            }
        }
        foreach (self::SOURCES as $name => $column) {
            if ($this->sourceConstraints($name, $column)->isEmpty()) {
                Schema::table($name, fn (Blueprint $table) => $table->foreign($column)
                    ->references('id')->on('characters')->onDelete($name === 'guild_applications' ? 'set null' : 'cascade'));
            }
        }
    }

    private function sourceConstraints(string $table, string $column): Collection
    {
        return collect(Schema::getForeignKeys($table))->filter(fn (array $key) => $key['columns'] === [$column]
            && $key['foreign_table'] === 'characters'
            && $key['foreign_columns'] === ['id']);
    }
};
