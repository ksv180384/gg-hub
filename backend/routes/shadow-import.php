<?php

use App\Http\Controllers\Api\GuildRosterImportController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth', 'ensure.not.banned', 'guild.member', 'guild.role.permission:manage-shadow-members'])
    ->prefix('guilds/{guild}/roster-import')
    ->group(function (): void {
        Route::post('/preview', [GuildRosterImportController::class, 'preview']);
        Route::post('/apply', [GuildRosterImportController::class, 'apply']);
    });
