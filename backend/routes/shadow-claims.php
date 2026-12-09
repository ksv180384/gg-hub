<?php

use App\Http\Controllers\Api\ShadowClaimController;
use Illuminate\Support\Facades\Route;

Route::prefix('shadow-claims/{character}')->whereNumber('character')->middleware('throttle:90,1')->group(function () {
    Route::post('preview', [ShadowClaimController::class, 'preview']);
    Route::middleware(['auth', 'ensure.not.banned'])->group(function () {
        Route::put('draft', [ShadowClaimController::class, 'draft']);
        Route::post('confirm', [ShadowClaimController::class, 'confirm']);
    });
});

Route::prefix('guilds/{guild}/shadow-members/{character}/claim-link')
    ->middleware(['auth', 'ensure.not.banned', 'guild.member', 'guild.role.permission:link-shadow-members'])
    ->group(function () {
        Route::get('candidates', [ShadowClaimController::class, 'candidates']);
        Route::get('', [ShadowClaimController::class, 'status']);
        Route::post('', [ShadowClaimController::class, 'issue']);
        Route::delete('', [ShadowClaimController::class, 'revoke']);
    });
