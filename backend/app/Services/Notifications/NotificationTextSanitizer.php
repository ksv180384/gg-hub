<?php

namespace App\Services\Notifications;

use Illuminate\Support\Facades\DB;

final class NotificationTextSanitizer
{
    private const REMOVED = "\0";

    private const LINK = <<<'REGEX'
        ~
            <(?<wrapped>(?:https?://|tg://|/)[^\s<>]+)>
          | (?<plain>
                (?: (?:https?|tg|discord):// | / | [\p{L}\d._-]+/ | (?:[\p{L}\d-]+\.)+[\p{L}]{2,}(?=[?\#]) | [?\#](?=\w+=) )
                (?:[^\s<>"«»()\[\]]|\[[\w-]*\])+
            )
        ~ixu
        REGEX;

    private const PERSONAL_LINK = <<<'REGEX'
        ~
            (?:^|[/\#]) (?:users?|(?:my-)?characters?|profiles?|roster|members|claim-character|
                shadow-members|shadow-matches|shadow-claims|email/verify) / \d+ (?![\p{L}\d_])
          | [?\#&\[] (?:[\w-]*(?:user|character)[_-]?ids?|user|character|member[_-]?id)
                (?:\[id\]|\[\d*\]|\])? = \d+ (?![\p{L}\d_])
          | (?:^|/)(?:users?|characters?|profiles?)/?\?(?:[^#\s]*&)?id=\d+
          | \#(?:user|character)[_-]\d+(?![\p{L}\d_])
        ~ixu
        REGEX;

    private const EMAIL = <<<'REGEX'
        ~(?:mailto:)?(?:[\p{L}\p{M}\d!#$%&'*+/=?^_\x60{|}\~-]+(?:\.[\p{L}\p{M}\d!#$%&'*+/=?^_\x60{|}\~-]+)*|"[^"\r\n]+")
          @(?:\[[^\]\s]+\]|[\p{L}\p{M}\d-]+(?:\.[\p{L}\p{M}\d-]+)*)~ixu
        REGEX;

    public function title(string $text, int $objectId): string
    {
        $title = trim($this->clean($text));

        return $title === '' ? "№{$objectId}" : "«{$title}»";
    }

    public function clean(string $text): string
    {
        if (trim($text) === '') {
            return '';
        }

        $text = preg_replace_callback('~\[([^\]\r\n]*)\]\(([^()\s]+)\)~u', fn (array $link): string => $this->isPersonalLink($link[2]) ? ($link[1] !== '' ? $link[1] : self::REMOVED) : $link[0], $text) ?? '';
        $text = preg_replace_callback(self::LINK, $this->cleanLink(...), $text, flags: PREG_UNMATCHED_AS_NULL) ?? '';
        $text = preg_replace(self::EMAIL, self::REMOVED, $text) ?? '';

        // Match whole account and character names, including spaces and punctuation.
        // Longer names take precedence when two registered names overlap.
        $names = $this->namesIn($text);
        $word = '[\p{L}\p{M}\d_]';
        $handle = $word.'+(?:[.-]'.$word.'+)*';
        foreach ($names as $name) {
            $quoted = preg_quote($name, '~');
            $text = preg_replace('~(?<!'.$word.')@'.$quoted.'(?!'.$word.')(?:[.-]'.$word.'+)*~iu', self::REMOVED, $text) ?? '';
        }
        $text = preg_replace('~<@!?\d+>|(?<!'.$word.')@'.$handle.'~u', self::REMOVED, $text) ?? '';
        foreach ($names as $name) {
            $text = preg_replace('~(?<!'.$word.')'.preg_quote($name, '~').'(?!'.$word.')~iu', self::REMOVED, $text) ?? '';
        }

        // Only tidy whitespace touching a removal. Keep other spacing and line breaks verbatim.
        $text = preg_replace('~[(\[<«“"]\h*(?:\x00\h*)+[)\]>»”"]~u', self::REMOVED, $text) ?? '';
        $text = preg_replace('~^\h*(?:\x00\h*)+|\h*(?:\x00\h*)+(?=[,.;:!?…)\]»]|$)~mu', '', $text) ?? '';

        return preg_replace_callback('~\h*(?:\x00\h*)+~u', static fn (array $match): string => preg_match('~\h~u', $match[0]) ? ' ' : '', $text) ?? '';
    }

    /** @param array<string|int, string|null> $match */
    private function cleanLink(array $match): string
    {
        $url = $match['wrapped'] ?? $match['plain'];
        if (! $this->isPersonalLink($url)) {
            return $match[0];
        }
        if ($match['wrapped'] !== null) {
            return self::REMOVED;
        }

        return self::REMOVED.substr($url, strlen(rtrim($url, '.,;:!?')));
    }

    private function isPersonalLink(string $url): bool
    {
        $decoded = rawurldecode(html_entity_decode($url, ENT_QUOTES | ENT_HTML5, 'UTF-8'));

        return preg_match(self::PERSONAL_LINK, $decoded) === 1;
    }

    /** @return iterable<string> */
    private function namesIn(string $text): iterable
    {
        $containsName = 'INSTR(LOWER(?), LOWER(TRIM(name))) > 0';
        $characters = DB::table('characters')->select('name')->whereRaw($containsName, [$text]);

        return DB::table('users')->select('name')->whereRaw($containsName, [$text])
            ->unionAll($characters)
            ->pluck('name')
            ->map(static fn (string $name): string => trim($name))
            ->reject(static fn (string $name): bool => $name === '')
            ->uniqueStrict()
            ->sortByDesc(static fn (string $name): int => strlen($name));
    }
}
