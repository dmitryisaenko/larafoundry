<?php

declare(strict_types=1);

use Dmitryisaenko\LaraFoundry\Support\Throttle;
use Illuminate\Support\Facades\Route;

it('gives every throttled route a counter of its own', function () {
    $shared = collect(Route::getRoutes()->getRoutes())
        ->flatMap(fn ($route) => collect($route->middleware())
            ->filter(fn ($one) => is_string($one) && preg_match('/^throttle:\d+(,\d+)?$/', $one) === 1)
            ->map(fn () => $route->uri()));

    expect($shared->all())->toBe([])
        ->and(Throttle::named('x', '3,1440'))->toBe('throttle:3,1440,lf-x')
        ->and(Throttle::named('x', '3'))->toBe('throttle:3,1,lf-x')
        ->and(Throttle::named('x', '3,1440,own'))->toBe('throttle:3,1440,own');
});
