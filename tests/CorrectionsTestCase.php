<?php

declare(strict_types=1);

namespace Dmitryisaenko\LaraFoundry\Tests;

/** The corrections switched on, with a console that is never reached for real: the tests fake its answers. */
abstract class CorrectionsTestCase extends AuthTestCase
{
    protected function defineEnvironment($app): void
    {
        parent::defineEnvironment($app);
        $app['config']->set('larafoundry-corrections.enabled', true);
        $app['config']->set('larafoundry-corrections.console', ['url' => 'https://console.test/', 'key' => 'shop.secret']);
        $app['config']->set('app.name', 'Крамниця');
    }
}
