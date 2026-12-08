<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('guild_applications', function (Blueprint $table): void {
            $table->string('invited_by_character_name')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('guild_applications', function (Blueprint $table): void {
            $table->dropColumn('invited_by_character_name');
        });
    }
};
