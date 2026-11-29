<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        foreach (['guild_user_dkp_balances', 'guild_dkp_ledger_entries'] as $name) {
            Schema::table($name, function (Blueprint $table) {
                $table->unsignedBigInteger('user_id')->nullable()->change();
                // Keep the original account identifier when a confirmed character is later deleted.
                $table->unsignedBigInteger('shadow_character_id')->nullable()->index();
            });
        }

        Schema::table('guild_user_dkp_balances', function (Blueprint $table) {
            $table->unique(['guild_id', 'shadow_character_id'], 'guild_shadow_dkp_unique');
            $table->foreignId('transferred_to_user_id')->nullable()->constrained('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        if (DB::table('guild_dkp_ledger_entries')->whereNull('user_id')->exists()
            || DB::table('guild_user_dkp_balances')->whereNull('user_id')->exists()) {
            throw new RuntimeException('Перед откатом перенесите историю ДКП теневых участников.');
        }

        Schema::table('guild_user_dkp_balances', function (Blueprint $table) {
            $table->dropConstrainedForeignId('transferred_to_user_id');
            $table->dropUnique('guild_shadow_dkp_unique');
        });

        foreach (['guild_user_dkp_balances', 'guild_dkp_ledger_entries'] as $name) {
            Schema::table($name, function (Blueprint $table) {
                $table->dropIndex(['shadow_character_id']);
                $table->dropColumn('shadow_character_id');
                $table->unsignedBigInteger('user_id')->nullable(false)->change();
            });
        }
    }
};
