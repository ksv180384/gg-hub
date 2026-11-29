<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('guild_shadow_claim_links', function (Blueprint $table) {
            $table->foreignId('character_id')->primary()->constrained()->cascadeOnDelete();
            $table->foreignId('guild_id')->constrained()->cascadeOnDelete();
            $table->foreignId('issued_by')->constrained('users')->cascadeOnDelete();
            $table->char('token_hash', 64);
            $table->timestamp('expires_at')->index();
            $table->json('resolutions');
            $table->char('conflicts_version', 64);
        });

        Schema::create('guild_shadow_claim_drafts', function (Blueprint $table) {
            $table->foreignId('character_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->json('fields');
            $table->primary(['character_id', 'user_id']);
        });

        Schema::create('guild_shadow_claims', function (Blueprint $table) {
            $table->foreignId('character_id')->primary()->constrained()->cascadeOnDelete();
            $table->foreignId('guild_id')->constrained()->cascadeOnDelete();
            $table->foreignId('target_character_id')->constrained('characters')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('officer_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('source', 32);
            $table->char('operation_id', 32)->nullable();
            $table->timestamp('claimed_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('guild_shadow_claims');
        Schema::dropIfExists('guild_shadow_claim_drafts');
        Schema::dropIfExists('guild_shadow_claim_links');
    }
};
