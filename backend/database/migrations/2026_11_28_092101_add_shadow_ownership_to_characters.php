<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $maria = in_array(DB::getDriverName(), ['mariadb', 'mysql'], true);
        $normalized = 'LOWER(TRIM(name))'.($maria ? ' COLLATE utf8mb4_bin' : '');
        $collision = DB::table('characters')
            ->selectRaw("server_id, {$normalized} AS nickname")
            ->whereNotNull('user_id')
            ->groupBy('server_id', 'nickname')
            ->havingRaw('COUNT(*) > 1')
            ->first();

        if ($collision) {
            throw new RuntimeException("Существующие персонажи с одинаковым ником «{$collision->nickname}» на сервере #{$collision->server_id}. Исправьте совпадение перед миграцией.");
        }

        Schema::table('characters', function (Blueprint $table) {
            $table->unsignedBigInteger('user_id')->nullable()->change();
            $table->foreignId('shadow_guild_id')->nullable()->constrained('guilds')->nullOnDelete();
            $table->timestamp('shadow_archived_at')->nullable();
            $table->foreignId('merged_into_character_id')->nullable()->constrained('characters')->nullOnDelete();
        });

        Schema::table('characters', function (Blueprint $table) use ($maria) {
            $ownedName = $table->string('owned_name')->nullable()
                ->virtualAs('CASE WHEN user_id IS NOT NULL THEN LOWER(TRIM(name)) END');
            if ($maria) {
                $ownedName->collation('utf8mb4_bin');
            }
            $table->unique(['server_id', 'owned_name']);
        });

        Schema::table('guild_applications', function (Blueprint $table) {
            $table->foreignId('shadow_character_id')->nullable()->constrained('characters')->nullOnDelete();
            $table->foreignId('shadow_invited_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->json('shadow_resolutions')->nullable();
            $table->char('shadow_conflicts_version', 64)->nullable();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (DB::table('characters')->whereNull('user_id')->exists()) {
            throw new RuntimeException('Откат требует предварительного переноса теневых персонажей.');
        }

        Schema::table('guild_applications', function (Blueprint $table) {
            $table->dropConstrainedForeignId('shadow_character_id');
            $table->dropConstrainedForeignId('shadow_invited_by_user_id');
            $table->dropColumn(['shadow_resolutions', 'shadow_conflicts_version']);
        });
        Schema::table('characters', function (Blueprint $table) {
            if (in_array(DB::getDriverName(), ['mariadb', 'mysql'], true)
                && ! Schema::hasIndex('characters', ['server_id'])) {
                $table->index('server_id', 'characters_server_rollback_index');
            }
            $table->dropUnique(['server_id', 'owned_name']);
            $table->dropColumn('owned_name');
        });
        Schema::table('characters', function (Blueprint $table) {
            $table->dropConstrainedForeignId('merged_into_character_id');
            $table->dropConstrainedForeignId('shadow_guild_id');
            $table->dropColumn('shadow_archived_at');
            $table->unsignedBigInteger('user_id')->nullable(false)->change();
        });
    }
};
