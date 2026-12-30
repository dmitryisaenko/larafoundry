<?php

declare(strict_types=1);

namespace Dmitryisaenko\LaraFoundry\Corrections\Support;

use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * The screenshots of a correction while they wait for the console. Anybody may send one, so a picture is drawn anew and
 * never kept as it came; it may show anything, so no address leads to it.
 */
final class CorrectionPictures
{
    /** With one correction (resources/js/corrections.js has the same numbers). */
    public const MOST = 5;

    /** Letters of a picture as it comes, `data:image/...;base64,`: five of them go into the 8 MB PHP takes by default. */
    public const LONGEST = 1_500_000;

    /** Points: each takes four bytes of the memory while it is drawn. */
    private const POINTS = 12_500_000;

    /** Bytes of one as the console gets it. A photo drawn anew may come out heavier than it was. */
    private const HEAVIEST = 1_400_000;

    /** The name it is kept under, or null when it is not a picture. */
    public static function keep(string $sent): ?string
    {
        if (preg_match('~^data:image/(?:png|jpeg|webp);base64,~', $sent, $kind) !== 1 || ! function_exists('imagewebp')) {
            return null;
        }
        $bytes = base64_decode(substr($sent, strlen($kind[0])), true);
        $size = $bytes === false ? false : @getimagesizefromstring($bytes);
        if ($size === false || $size[0] < 1 || $size[1] < 1 || $size[0] * $size[1] > self::POINTS) {
            return null;
        }
        $image = @imagecreatefromstring($bytes);
        if ($image === false) {
            return null;
        }

        imagepalettetotruecolor($image); // webp knows no other
        foreach ([88, 70, 50] as $quality) {
            ob_start();
            $drawn = imagewebp($image, null, $quality);
            $webp = (string) ob_get_clean();
            if ($drawn && $webp !== '' && strlen($webp) <= self::HEAVIEST) {
                $name = Str::random(40);

                return self::disk()->put(self::path($name), $webp) ? $name : null;
            }
        }

        return null;
    }

    public static function read(string $name): ?string
    {
        return self::disk()->get(self::path($name));
    }

    /** @param  list<string>  $names */
    public static function forget(array $names): void
    {
        self::disk()->delete(array_map(self::path(...), $names));
    }

    private static function path(string $name): string
    {
        return "larafoundry/corrections/{$name}.webp";
    }

    private static function disk(): Filesystem
    {
        return Storage::disk((string) config('larafoundry-corrections.disk', 'local'));
    }
}
