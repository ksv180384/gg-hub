<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasIndex('constant_party_members', 'cp_members_character_index')) {
            Schema::table('constant_party_members', fn (Blueprint $table) => $table->index('character_id', 'cp_members_character_index'));
        }
        if (Schema::hasIndex('constant_party_members', 'cp_members_character_unique')) {
            Schema::table('constant_party_members', fn (Blueprint $table) => $table->dropUnique('cp_members_character_unique'));
        }
    }

    public function down(): void
    {
        if (DB::table('constant_party_members')->groupBy('character_id')->havingRaw('COUNT(*) > 1')->exists()) {
            throw new RuntimeException('Откат невозможен, пока один персонаж состоит в нескольких КП.');
        }
        if (! Schema::hasIndex('constant_party_members', 'cp_members_character_unique')) {
            Schema::table('constant_party_members', fn (Blueprint $table) => $table->unique('character_id', 'cp_members_character_unique'));
        }
        if (Schema::hasIndex('constant_party_members', 'cp_members_character_index')) {
            Schema::table('constant_party_members', fn (Blueprint $table) => $table->dropIndex('cp_members_character_index'));
        }
    }
};
