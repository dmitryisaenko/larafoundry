<?php

declare(strict_types=1);

namespace Dmitryisaenko\LaraFoundry\Media\Support;

use Dmitryisaenko\LaraFoundry\Media\Contracts\AvatarGenerator;
use Illuminate\Support\Str;

/**
 * Default {@see AvatarGenerator}: initials rendered inline as an SVG data URI
 * (phase 2.4).
 *
 * Returning an SVG data URI (not a stored PNG/JPEG) is deliberate. It needs no
 * GD/Imagick extension, it never writes a file, so a user with no uploaded avatar
 * produces zero orphans (recon finding #3), and the result is derived purely from
 * the seed, with no persistence to keep in sync.
 *
 * Drawn here since v0.60.3. Until then by laravolt/avatar, of which this circle was
 * all we used: every release our PHP and image library allow has an advisory, and
 * Composer refuses to install them. The circle and the initials are as it made them.
 */
class InitialsAvatarGenerator implements AvatarGenerator
{
    private const COLOUR = '#CCCCCC';

    private const INK = '#FFFFFF';

    public function url(string $seed, array $options = []): string
    {
        $config = config('larafoundry-media.avatar', []);

        $size = (int) ($options['size'] ?? $config['size'] ?? 256);
        $shape = (string) ($options['shape'] ?? $config['shape'] ?? 'circle');
        $chars = (int) ($options['chars'] ?? $config['chars'] ?? 2);

        // A neutral glyph for an empty name: a placeholder rather than a blank.
        $label = trim($seed) !== '' ? trim($seed) : '?';
        [$colour, $ink] = [self::COLOUR, self::INK];
        $half = $size / 2;
        $under = $shape === 'square'
            ? "<rect width=\"{$size}\" height=\"{$size}\" fill=\"{$colour}\" />"
            : "<circle cx=\"{$half}\" cy=\"{$half}\" r=\"{$half}\" fill=\"{$colour}\" />";

        return 'data:image/svg+xml;base64,'.base64_encode(
            "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"{$size}\" height=\"{$size}\" viewBox=\"0 0 {$size} {$size}\">{$under}"
            .'<text font-size="'.(int) round($size * 0.5).'" fill="'.$ink.'" x="50%" y="50%" dy=".1em" style="line-height:1" alignment-baseline="middle" text-anchor="middle" dominant-baseline="central">'
            .e($this->initials($label, $chars)).'</text></svg>'
        );
    }

    /** The first letters of the words, or of the only word; of an address, of what stands before the @. */
    private function initials(string $label, int $chars): string
    {
        if (filter_var($label, FILTER_VALIDATE_EMAIL) !== false) {
            $label = str_replace('.', ' ', Str::before($label, '@'));
        }
        $words = preg_split('/\s+/u', $label, -1, PREG_SPLIT_NO_EMPTY) ?: [$label];

        return count($words) === 1
            ? mb_substr($words[0], 0, $chars)
            : implode('', array_map(fn (string $word): string => mb_substr($word, 0, 1), array_slice($words, 0, $chars)));
    }
}
