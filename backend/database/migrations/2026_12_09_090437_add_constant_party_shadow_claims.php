<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('characters', function (Blueprint $table) {
            $table->foreignId('shadow_party_id')->nullable()->constrained('constant_parties')->nullOnDelete();
            $table->index(['shadow_party_id', 'merged_into_character_id'], 'party_shadow_history');
        });

        Schema::create('constant_party_claim_links', function (Blueprint $table) {
            $table->foreignId('character_id')->primary()->constrained()->cascadeOnDelete();
            $table->foreignId('constant_party_id')->constrained()->cascadeOnDelete();
            $table->foreignId('issued_by')->constrained('users')->cascadeOnDelete();
            $table->foreignId('requested_character_id')->nullable()->constrained('characters')->cascadeOnDelete();
            $table->unsignedBigInteger('merge_member_id')->nullable();
            $table->char('token_hash', 64);
            $table->timestamp('expires_at');
            $table->foreignId('claimed_by')->nullable()->constrained('users')->cascadeOnDelete();
            $table->timestamp('claimed_at')->nullable();
        });
    }

    public function down(): void
    {
        if (DB::table('characters')->whereNotNull('shadow_party_id')->exists()) {
            throw new RuntimeException('Перед откатом перенесите теневые карточки КП и связи с их историей.');
        }
        Schema::dropIfExists('constant_party_claim_links');
        Schema::table('characters', function (Blueprint $table) {
            $table->dropForeign(['shadow_party_id']);
            $table->dropIndex('party_shadow_history');
            $table->dropColumn('shadow_party_id');
        });
    }
};
