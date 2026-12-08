<?php

namespace App\Http\Controllers;

use App\Services\Notifications\GuildLinkBuilder;
use Domains\Game\Models\Game;
use Domains\Guild\Models\Guild;
use Domains\Post\Enums\PostStatus;
use Domains\Post\Models\Post;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Response as ResponseFacade;
use Spatie\Sitemap\Sitemap;
use Spatie\Sitemap\Tags\Url;

final class SitemapController extends Controller
{
    public function __construct(
        private readonly GuildLinkBuilder $guildLinkBuilder,
    ) {}

    public function __invoke(Request $request): Response
    {
        $mainOrigin = $this->guildLinkBuilder->baseUrlForGame(null);
        $mainHost = parse_url($mainOrigin, PHP_URL_HOST);
        $host = $request->getHost();
        $game = null;
        if ($host !== $mainHost) {
            $suffix = '.'.$mainHost;
            abort_unless(str_ends_with($host, $suffix), 404);
            $slug = substr($host, 0, -strlen($suffix));
            $game = Game::query()->where('slug', $slug)->where('is_active', true)->firstOrFail();
        }

        $origin = $this->guildLinkBuilder->baseUrlForGame($game?->slug);
        $sitemap = Sitemap::create();
        $sitemap->add(Url::create($origin.'/')->setPriority(1.0));
        $sitemap->add(Url::create($origin.'/guilds')->setPriority(0.9));
        if ($game) {
            $this->addGuildUrls($sitemap, $game, $origin);
        } else {
            $sitemap->add(Url::create($origin.'/games')->setPriority(0.9));
        }
        $this->addGlobalPostUrls($sitemap, $game, $origin);

        return $this->xmlResponse($sitemap);
    }

    private function addGuildUrls(Sitemap $sitemap, Game $game, string $origin): void
    {
        Guild::query()
            ->where('game_id', $game->id)
            ->select(['id', 'updated_at'])
            ->chunkById(500, function ($guilds) use ($sitemap, $origin) {
                foreach ($guilds as $guild) {
                    $url = Url::create($origin.$this->guildLinkBuilder->guildPath($guild).'/info')
                        ->setChangeFrequency(Url::CHANGE_FREQUENCY_WEEKLY)
                        ->setPriority(0.7);
                    if ($guild->updated_at) {
                        $url->setLastModificationDate($guild->updated_at);
                    }
                    $sitemap->add($url);
                }
            }, 'id');
    }

    private function addGlobalPostUrls(Sitemap $sitemap, ?Game $game, string $origin): void
    {
        Post::query()
            ->where('posts.is_visible_global', true)
            ->where('posts.status_global', PostStatus::Published->value)
            ->whereNotNull('posts.published_at_global')
            ->where('game_id', $game?->id)
            ->select(['id', 'published_at_global', 'updated_at'])
            ->chunkById(500, function ($posts) use ($sitemap, $origin) {
                foreach ($posts as $post) {
                    $sitemap->add(
                        Url::create($origin.'/posts/'.$post->id)
                            ->setLastModificationDate($post->updated_at ?? $post->published_at_global)
                            ->setChangeFrequency(Url::CHANGE_FREQUENCY_WEEKLY)
                            ->setPriority(0.6)
                    );
                }
            });
    }

    private function xmlResponse(Sitemap $sitemap): Response
    {
        return ResponseFacade::make($sitemap->render(), 200, [
            'Content-Type' => 'application/xml; charset=UTF-8',
            'Cache-Control' => 'public, max-age=600',
        ]);
    }
}
