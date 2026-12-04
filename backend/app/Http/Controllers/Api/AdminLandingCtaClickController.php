<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\Landing\LandingCtaClickStatsResource;
use Domains\Analytics\Models\LandingCtaClick;
use Illuminate\Support\Carbon;

class AdminLandingCtaClickController extends Controller
{
    public function stats(): LandingCtaClickStatsResource
    {
        $counts = LandingCtaClick::query()
            ->selectRaw('COUNT(CASE WHEN button = ? THEN 1 END) AS start_free', ['start_free'])
            ->selectRaw('COUNT(CASE WHEN button = ? THEN 1 END) AS create_account', ['create_account'])
            ->selectRaw('SUM(cookie_necessary_clicks) AS cookie_necessary_clicks')
            ->selectRaw('SUM(cookie_allow_all_clicks) AS cookie_allow_all_clicks')
            ->selectRaw('MAX(CASE WHEN cookie_click_date IS NULL THEN created_at END) AS last_click_at')
            ->toBase()
            ->first();

        $startFree = (int) $counts->start_free;
        $createAccount = (int) $counts->create_account;

        return new LandingCtaClickStatsResource([
            'total' => $startFree + $createAccount,
            'start_free' => $startFree,
            'create_account' => $createAccount,
            'cookie_necessary_clicks' => (int) $counts->cookie_necessary_clicks,
            'cookie_allow_all_clicks' => (int) $counts->cookie_allow_all_clicks,
            'last_click_at' => $counts->last_click_at !== null
                ? Carbon::parse($counts->last_click_at)->toIso8601String()
                : null,
        ]);
    }
}
