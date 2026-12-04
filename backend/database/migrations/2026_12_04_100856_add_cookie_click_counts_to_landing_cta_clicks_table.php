<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('landing_cta_clicks', function (Blueprint $table): void {
            $table->date('cookie_click_date')->nullable()->unique();
            $table->unsignedBigInteger('cookie_necessary_clicks')->default(0);
            $table->unsignedBigInteger('cookie_allow_all_clicks')->default(0);
        });
    }

    public function down(): void
    {
        DB::table('landing_cta_clicks')->whereNotNull('cookie_click_date')->delete();

        Schema::table('landing_cta_clicks', function (Blueprint $table): void {
            $table->dropUnique(['cookie_click_date']);
            $table->dropColumn(['cookie_click_date', 'cookie_necessary_clicks', 'cookie_allow_all_clicks']);
        });
    }
};
