<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! in_array(DB::getDriverName(), ['mariadb', 'mysql'], true)
            || in_array('2026_04_18_100000_add_created_by_user_id_to_tags_table', app('migration.repository')->getRan(), true)) {
            return;
        }

        $wasRenamed = Schema::hasColumn('tags', 'used_by_user_id');
        $column = $wasRenamed ? 'used_by_user_id' : 'created_by_user_id';
        $keys = collect(Schema::getForeignKeys('tags'));
        $oldKey = $keys->firstWhere('name', 'tags_created_by_user_id_foreign');

        // MySQL retains both names when the next migration renames the column.
        // Free them atomically so the new creator column can use its conventional key.
        if (($oldKey['columns'] ?? []) === [$column]) {
            $renameIndex = Schema::hasIndex('tags', 'tags_created_by_user_id_foreign')
                ? ', RENAME INDEX tags_created_by_user_id_foreign TO tags_legacy_user_index'
                : '';
            DB::statement("ALTER TABLE tags DROP FOREIGN KEY tags_created_by_user_id_foreign{$renameIndex},
                ADD CONSTRAINT tags_used_by_user_id_foreign FOREIGN KEY ({$column}) REFERENCES users(id) ON DELETE SET NULL");
        }

        // The former DDL could have added the new column before failing to add its constraint.
        if ($wasRenamed && Schema::hasColumn('tags', 'created_by_user_id')
            && ! $keys->contains('columns', ['created_by_user_id'])) {
            Schema::table('tags', function (Blueprint $table): void {
                $table->foreign('created_by_user_id')->references('id')->on('users')->nullOnDelete();
            });
        }
    }

    public function down(): void
    {
        // Keep the valid relationships for installations that already used these names.
    }
};
