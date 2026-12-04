<?php

namespace App\Http\Resources\Landing;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Агрегированная статистика кликов по CTA на лендинге.
 *
 * @property array{total: int, start_free: int, create_account: int, cookie_necessary_clicks: int, cookie_allow_all_clicks: int, last_click_at: string|null} $resource
 */
class LandingCtaClickStatsResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'total' => $this->resource['total'],
            'start_free' => $this->resource['start_free'],
            'create_account' => $this->resource['create_account'],
            'cookie_necessary_clicks' => $this->resource['cookie_necessary_clicks'],
            'cookie_allow_all_clicks' => $this->resource['cookie_allow_all_clicks'],
            'last_click_at' => $this->resource['last_click_at'],
        ];
    }
}
