<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('guild_roster_imports', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('guild_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->uuid('operation_id');
            $table->char('request_hash', 64);
            $table->json('result');
            $table->timestamp('created_at');
            $table->unique(['guild_id', 'user_id', 'operation_id'], 'guild_roster_import_operation');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('guild_roster_imports');
    }
};
