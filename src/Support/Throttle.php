<?php

declare(strict_types=1);

namespace Dmitryisaenko\LaraFoundry\Support;

/**
 * The `throttle` middleware with a counter of its own. Without a prefix every
 * throttled route of a person shares ONE counter, which lives as long as whoever
 * touched it first said: an export of personal data ("3,1440") once kept the PIN
 * screen shut for a day. So no route here says `throttle:6,1` alone.
 */
final class Throttle
{
    /** @param  string  $limit  "attempts,minutes"; a host's own third part, a prefix, stays */
    public static function named(string $name, string $limit): string
    {
        return 'throttle:'.$limit.(substr_count($limit, ',') < 2 ? ','.(str_contains($limit, ',') ? '' : '1,').'lf-'.$name : '');
    }
}
