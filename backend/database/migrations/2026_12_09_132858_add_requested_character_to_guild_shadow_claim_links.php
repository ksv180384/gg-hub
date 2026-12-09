<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('guild_shadow_claim_links', function (Blueprint $table) {
            $table->foreignId('requested_character_id')->nullable()->constrained('characters')->cascadeOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        // A personal token must never become an unrestricted link.
        DB::table('guild_shadow_claim_links')->whereNotNull('requested_character_id')->delete();
        Schema::table('guild_shadow_claim_links', function (Blueprint $table) {
            $table->dropConstrainedForeignId('requested_character_id');
        });
    }
};
