<?php

declare(strict_types=1);
use Illuminate\Support\Facades\Blade;
use Illuminate\Support\Facades\Route;

it('merges the larafoundry config', function () {
    expect(config('larafoundry.tenancy.mode'))->toBe('teams')
        ->and(config('larafoundry.billing.enabled'))->toBeFalse();
});

it('registers the install command', function () {
    $this->artisan('larafoundry:install')->assertSuccessful();
});

it('has no address of the corrections while they are off', function () {
    expect(Route::has('larafoundry.corrections.store'))->toBeFalse()
        ->and(trim(Blade::render('a @larafoundryCorrectionsHint')))->toBe('a');
});
