<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Landing\StoreCookieChoiceClickRequest;
use App\Http\Requests\Landing\StoreLandingCtaClickRequest;
use App\Http\Resources\Landing\LandingCtaClickResource;
use Domains\Analytics\Models\LandingCtaClick;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;

class LandingCtaClickController extends Controller
{
    public function store(StoreLandingCtaClickRequest $request): JsonResponse
    {
        $ua = $request->userAgent();
        if ($ua !== null && strlen($ua) > 2000) {
            $ua = substr($ua, 0, 2000);
        }

        $click = LandingCtaClick::query()->create([
            'button' => $request->validated('button'),
            'user_agent' => $ua,
            'ip_address' => $request->ip(),
        ]);

        return (new LandingCtaClickResource($click))->response()->setStatusCode(201);
    }

    public function storeCookieChoice(StoreCookieChoiceClickRequest $request): Response
    {
        $column = match ($request->validated('choice')) {
            'necessary' => 'cookie_necessary_clicks',
            'analytics' => 'cookie_allow_all_clicks',
        };

        LandingCtaClick::query()->upsert([
            'button' => 'cookie_settings',
            'cookie_click_date' => today()->toDateString(),
            $column => 1,
        ], ['cookie_click_date'], [$column => DB::raw($column.' + 1')]);

        return response()->noContent();
    }
}
