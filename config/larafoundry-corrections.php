<?php

declare(strict_types=1);

/*
|--------------------------------------------------------------------------
| LaraFoundry — corrections sent from the pages (v0.61.0)
|--------------------------------------------------------------------------
| A visitor selects a text and proposes another wording, or, with nothing
| selected, sends screenshots with a few words. What is sent goes to a console
| that gathers it from every project; the same console decides who may send what.
|
| Everything here is per installation. With `enabled` off, or without the
| address and the key, no route is registered and the pages get no script.
*/

return [

    'enabled' => (bool) env('LARAFOUNDRY_CORRECTIONS', false),

    /*
    | The console: its address without a path, and the key it has given to this
    | project. The address is https, but for a console on the same machine.
    */
    'console' => [
        'url' => env('LARAFOUNDRY_CORRECTIONS_URL'),
        'key' => env('LARAFOUNDRY_CORRECTIONS_KEY'),
    ],

    /*
    | The page of this installation in the console. null => config('app.name').
    */
    'name' => env('LARAFOUNDRY_CORRECTIONS_NAME'),

    /*
    | Where the screenshots wait until the console has them. They may show
    | anything, so never a public disk.
    */
    'disk' => 'local',

    /*
    | How many may wait at once, all of them and those with screenshots of one
    | person (all the guests together count as one). Anybody may send.
    */
    'most' => 500,
    'most_pictured' => 60,

];
