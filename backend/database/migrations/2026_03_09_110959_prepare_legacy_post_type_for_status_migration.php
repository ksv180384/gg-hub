<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (in_array('2026_03_09_111000_change_post_status_columns_to_enum', app('migration.repository')->getRan(), true)
            || Schema::hasColumn('posts', 'type')) {
            return;
        }

        // The next migration changes this historical column, and the June migration removes it.
        Schema::table('posts', function (Blueprint $table): void {
            $table->string('type')->nullable();
        });
    }

    public function down(): void
    {
        // Older installations can already have data in this column.
    }
};
