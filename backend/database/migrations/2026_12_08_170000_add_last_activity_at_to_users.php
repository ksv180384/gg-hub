<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->unsignedBigInteger('last_activity_at')->nullable();
        });

        DB::table('users')->whereNull('last_activity_at')->update([
            'last_activity_at' => DB::table('sessions')
                ->selectRaw('MAX(last_activity)')
                ->whereColumn('sessions.user_id', 'users.id'),
        ]);
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('last_activity_at');
        });
    }
};
