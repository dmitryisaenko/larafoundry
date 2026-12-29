<?php

declare(strict_types=1);

use Dmitryisaenko\LaraFoundry\Media\Contracts\AvatarGenerator;
use Dmitryisaenko\LaraFoundry\Media\Support\InitialsAvatarGenerator;

/**
 * The default avatar generator renders initials inline as an SVG data URI — no
 * stored file, no GD dependency (phase 2.4).
 */
beforeEach(function () {
    $this->generator = app(InitialsAvatarGenerator::class);
});

it('binds the AvatarGenerator contract to the initials generator by default', function () {
    expect(app(AvatarGenerator::class))->toBeInstanceOf(InitialsAvatarGenerator::class);
});

it('returns a base64 svg data uri', function () {
    $url = $this->generator->url('Ada Lovelace');

    expect($url)->toStartWith('data:image/svg+xml;base64,');

    $svg = base64_decode(substr($url, strlen('data:image/svg+xml;base64,')));
    expect($svg)->toContain('<svg');
});

it('is deterministic for the same seed', function () {
    expect($this->generator->url('Grace Hopper'))
        ->toBe($this->generator->url('Grace Hopper'));
});

it('still renders a placeholder for an empty name', function () {
    $url = $this->generator->url('   ');

    expect($url)->toStartWith('data:image/svg+xml;base64,');
});

it('takes the first letters of the words and writes them as text', function (string $name, string $letters) {
    $svg = base64_decode(substr($this->generator->url($name), strlen('data:image/svg+xml;base64,')));

    expect($svg)->toContain('fill="#CCCCCC"')->toContain(">{$letters}</text>")
        ->and(simplexml_load_string($svg))->not->toBeFalse();
})->with([['Ада Лавлейс Кінг', 'АЛ'], ['Дмитро', 'Дм'], ['joe.doe@x.test', 'jd'], ['  Ї ', 'Ї'], ['', '?'], ['<b> &x', '&lt;&amp;']]);

it('draws the size and the shape asked for', function () {
    $svg = base64_decode(substr($this->generator->url('Ada', ['size' => 40, 'shape' => 'square', 'chars' => 1]), strlen('data:image/svg+xml;base64,')));

    expect($svg)->toContain('viewBox="0 0 40 40"')->toContain('<rect')->toContain('>A</text>')->not->toContain('<circle');
});
