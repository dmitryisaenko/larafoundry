<?php

declare(strict_types=1);

use Dmitryisaenko\LaraFoundry\Admin\Http\Controllers\ImpersonateController;
use Dmitryisaenko\LaraFoundry\Corrections\Http\Controllers\CorrectionsController;
use Dmitryisaenko\LaraFoundry\Corrections\Models\Correction;
use Dmitryisaenko\LaraFoundry\Corrections\Support\CorrectionPictures;
use Dmitryisaenko\LaraFoundry\Corrections\Support\CorrectionRules;
use Dmitryisaenko\LaraFoundry\Tests\Fixtures\User;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Factory;
use Illuminate\Support\Facades\Blade;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

const WORDING = ['way' => 'keys', 'path' => '/en/help', 'place' => 'The first order', 'text_before' => 'Press ', 'was' => 'the button', 'text_after' => ' on the right', 'proposed' => 'the green button', 'lang' => 'en'];

/** A new project as the console sets it: a guest corrects texts, everything else is by the secret. */
function correctionRules(array $change = []): array
{
    $secret = ['all' => false, 'computer' => true, 'phone' => true];

    return array_replace_recursive([
        'guest' => ['text' => [...$secret, 'all' => true], 'pictures' => $secret],
        'user' => ['text' => $secret, 'pictures' => $secret],
        'combination' => 'ctrl+shift+Enter',
    ], $change);
}

function correctionPicture(string $kind = 'png'): string
{
    $image = imagecreatetruecolor(12, 8);
    ob_start();
    $kind === 'png' ? imagepng($image) : imagejpeg($image);

    return "data:image/{$kind};base64,".base64_encode((string) ob_get_clean());
}

function correctionPerson(string $email = 'olena@shop.test'): User
{
    return User::query()->forceCreate(['name' => 'Olena', 'email' => $email, 'password' => 'secret-password', 'email_verified_at' => now()]);
}

beforeEach(function () {
    Storage::fake('local');
    Http::preventStrayRequests();
    Http::fake(['console.test/*' => Http::response(status: 503)]);
    app(CorrectionRules::class)->keep(correctionRules());
});

/** From here on the console answers. */
function consoleAnswers(array $rules, int $taken = 201): void
{
    Http::swap(new Factory);
    Http::preventStrayRequests();
    Http::fake(['console.test/api/corrections/rules' => Http::response($rules), 'console.test/api/corrections' => Http::response(status: $taken)]);
    Cache::flush();
}

it('lets a guest correct a text and keeps it until the console takes it', function () {
    $this->postJson('/corrections', WORDING)->assertCreated()->assertContent('[]');

    $kept = Correction::query()->sole();
    expect($kept->body)->toMatchArray([
        'path' => '/en/help', 'text_before' => 'Press ', 'was' => 'the button', 'text_after' => ' on the right', 'proposed' => 'the green button', 'lang' => 'en',
        'site' => 'http://localhost', 'who' => 'guest', 'way' => 'keys', 'known' => false, 'tag' => 'normal', 'person' => null,
    ])->and($kept->user_id)->toBeNull();

    consoleAnswers(correctionRules());
    $this->artisan('larafoundry:corrections-sync')->assertSuccessful();

    expect(Correction::query()->count())->toBe(0);
    Http::assertSent(fn ($request) => $request->method() === 'POST' && $request->url() === 'https://console.test/api/corrections'
        && $request->header('X-Corrections-Key') === ['shop.secret'] && rawurldecode($request->header('X-Corrections-Name')[0]) === 'Крамниця'
        && json_decode(collect($request->data())->firstWhere('name', 'body')['contents'], true)['ref'] === $kept->ref);
});

it('takes one sent again for the same, and not for another', function () {
    $ref = '5b0c1f0e-8a53-4a0e-9d4e-0a8f6f2f7c11';
    foreach ([1, 2] as $time) { // our first answer was lost on the way
        $this->postJson('/corrections', [...WORDING, 'ref' => $ref])->assertCreated();
    }
    $kept = Correction::query()->sole();
    expect($kept->ref)->toBe($ref)->and($kept->body)->not->toHaveKey('ref');

    $this->postJson('/corrections', WORDING)->assertCreated(); // a window of an older version says none
    expect(Correction::query()->count())->toBe(2);
    $this->postJson('/corrections', [...WORDING, 'ref' => 'mine'])->assertUnprocessable();
});

it('sends at once when the console answers, after the visitor has been answered', function () {
    consoleAnswers(correctionRules());

    $this->postJson('/corrections', WORDING)->assertCreated();

    expect(Correction::query()->count())->toBe(0);
    Http::assertSentCount(2);
});

it('says to nobody but the server which combination is the secret one', function () {
    $ask = fn (array $way) => $this->postJson('/corrections/ask', $way)->assertOk();

    $ask(['way' => 'keys'])->assertJson(['text' => 'anybody', 'pictures' => null])->assertJsonPath('words.send', 'Send');
    $ask(['way' => 'code', 'combination' => 'ctrl+shift+Enter'])->assertJson(['text' => 'known', 'pictures' => 'known']);
    $ask(['way' => 'touch'])->assertJson(['text' => 'anybody', 'pictures' => 'known']);
    $ask(['way' => 'code', 'combination' => 'ctrl+alt+Enter'])->assertExactJson(['text' => null, 'pictures' => null]);
    $ask(['way' => 'code'])->assertExactJson(['text' => null, 'pictures' => null]);

    $this->actingAs(correctionPerson());
    $ask(['way' => 'keys'])->assertExactJson(['text' => null, 'pictures' => null]);
    $ask(['way' => 'code', 'combination' => 'ctrl+shift+Enter'])->assertJson(['text' => 'known', 'pictures' => 'known']);

    expect(Blade::render('@larafoundryCorrections'))->toContain('type="module"')->not->toContain('shift');
});

it('refuses on the server what the page was not allowed', function () {
    $remark = ['path' => '/', 'message' => 'The button is cut'];
    $this->postJson('/corrections', ['way' => 'keys', ...$remark])->assertForbidden();
    $this->postJson('/corrections', ['way' => 'code', 'combination' => 'ctrl+alt+Enter', ...$remark])->assertForbidden();
    $this->postJson('/corrections', [...WORDING, 'way' => 'whatever'])->assertJsonValidationErrorFor('way');
    $this->postJson('/corrections', $remark)->assertJsonValidationErrorFor('way');
    $this->actingAs(correctionPerson())->postJson('/corrections', WORDING)->assertForbidden();

    app(CorrectionRules::class)->keep(correctionRules(['user' => ['text' => ['computer' => false]], 'guest' => ['pictures' => ['phone' => false]]]));
    $this->postJson('/corrections', [...WORDING, 'way' => 'code', 'combination' => 'ctrl+shift+Enter'])->assertForbidden();
    $this->postJson('/corrections', [...WORDING, 'way' => 'touch'])->assertCreated();
    auth()->logout();
    $this->postJson('/corrections', ['way' => 'touch', ...$remark])->assertForbidden();

    expect(Correction::query()->count())->toBe(1);
});

it('marks what one of us has sent, and takes how soon only from them', function () {
    $this->postJson('/corrections', [...WORDING, 'tag' => 'urgent'])->assertCreated();
    $this->postJson('/corrections', [...WORDING, 'way' => 'code', 'combination' => 'ctrl+shift+Enter', 'tag' => 'urgent'])->assertCreated();
    $this->postJson('/corrections', ['way' => 'touch', 'path' => '/', 'message' => 'Cut'])->assertCreated();

    expect(Correction::query()->orderBy('id')->get()->map(fn ($kept) => [$kept->body['known'], $kept->body['tag']])->all())
        ->toBe([[false, 'normal'], [true, 'urgent'], [true, 'normal']]);
});

it('lets an operator signed in as somebody else do everything, and does not take them for that person', function () {
    app(CorrectionRules::class)->keep(['guest' => [], 'user' => []]);
    $person = correctionPerson();
    $this->actingAs($person)->postJson('/corrections', WORDING)->assertForbidden();

    $this->actingAs($person)->withSession([ImpersonateController::SESSION_KEY => 999])->postJson('/corrections', ['way' => 'keys', 'path' => '/orders', 'message' => 'Cut', 'tag' => 'important'])->assertCreated();

    expect(Correction::query()->sole()->body)->toMatchArray([
        'who' => 'operator', 'known' => true, 'tag' => 'important', 'person' => ['id' => (string) $person->id, 'name' => 'Olena', 'email' => 'olena@shop.test'],
    ]);
});

it('lets nobody until the console has answered, and keeps its last answer while it is silent', function () {
    DB::table('larafoundry_settings')->delete();
    Cache::flush();
    $this->postJson('/corrections', WORDING)->assertForbidden();
    expect(Blade::render('@larafoundryCorrections'))->toBe('');

    consoleAnswers(correctionRules());
    $this->artisan('larafoundry:corrections-sync')->assertSuccessful();
    Http::swap(new Factory);
    Http::fake(['*' => Http::response(status: 500)]);
    Cache::flush();
    $this->artisan('larafoundry:corrections-sync')->assertFailed();

    $this->postJson('/corrections', WORDING)->assertCreated();
});

it('takes whatever is not a plain yes in the answer of the console for a no', function () {
    $rules = app(CorrectionRules::class);

    expect($rules->keep('nonsense'))->toBeFalse()->and($rules->keep(['guest' => []]))->toBeFalse()
        ->and($rules->all()['guest']['text']['all'])->toBeTrue();
    $rules->keep(['guest' => ['text' => ['all' => 'yes', 'phone' => 1]], 'user' => ['text' => 'all'], 'combination' => 'ctrl+Enter']);
    expect(json_encode($rules->all()))->not->toContain('true')->and($rules->all()['combination'])->toBe('');
    // No combination in the console is not a combination of nothing.
    $rules->keep(correctionRules(['combination' => '']));
    $this->postJson('/corrections/ask', ['way' => 'code', 'combination' => ''])->assertExactJson(['text' => null, 'pictures' => null]);
});

it('tells which page it was and what draws it, and hides from us only the addresses of others', function () {
    Route::get('orders/{order}', [CorrectionsController::class, 'script'])->name('orders.show');
    $page = ['path' => '/orders/1404', 'query' => '?search=Bondar&page=2#notes', 'program' => true, 'component' => 'Orders/Show', 'message' => 'Cut', 'way' => 'touch'];
    app(CorrectionRules::class)->keep(correctionRules(['guest' => ['pictures' => ['all' => true]]]));

    $this->withHeader('User-Agent', 'Firefox')->postJson('/corrections', $page)->assertCreated();
    $this->postJson('/corrections', [...$page, 'way' => 'code', 'combination' => 'ctrl+shift+Enter'])->assertCreated();
    $this->postJson('/corrections', [...$page, 'program' => false])->assertCreated();
    $this->postJson('/corrections', [...$page, 'path' => '/nowhere/7', 'query' => '#7'])->assertCreated();
    // The key of a private link is its whole secret, letters too; a word of the address stays.
    $this->postJson('/corrections', [...$page, 'path' => '/en/report/0BK274aHFi35sxeMSrUrlrSyp/recommendations'])->assertCreated();

    [$theirs, $ours, $open, $nowhere, $private] = Correction::query()->orderBy('id')->get()->map(fn ($kept) => $kept->body)->all();
    expect($theirs)->toMatchArray(['path' => '/orders/…', 'query' => '?search=…&page=…', 'route' => 'orders.show', 'action' => CorrectionsController::class.'@script', 'component' => 'Orders/Show', 'browser' => 'Firefox'])
        ->and($theirs)->not->toHaveKey('program')
        ->and($private['path'])->toBe('/en/report/…/recommendations')
        ->and([$ours['path'], $ours['query']])->toBe(['/orders/1404', '?search=Bondar&page=2#notes'])
        ->and([$open['path'], $open['query']])->toBe(['/orders/1404', '?search=Bondar&page=2#notes'])
        ->and([$nowhere['path'], $nowhere['query'], $nowhere['route'], $nowhere['action']])->toBe(['/nowhere/…', '', '', '']);
});

it('sends screenshots drawn anew and keeps none of them after', function () {
    $this->postJson('/corrections', ['way' => 'touch', 'path' => '/', 'message' => '', 'pictures' => [correctionPicture(), correctionPicture('jpeg')]])->assertCreated();
    $names = Correction::query()->sole()->pictures;
    expect($names)->toHaveCount(2)->and(getimagesizefromstring((string) CorrectionPictures::read($names[0]))['mime'])->toBe('image/webp');

    consoleAnswers(correctionRules());
    $this->artisan('larafoundry:corrections-sync')->assertSuccessful();

    Http::assertSent(fn ($request) => collect($request->data())->where('name', 'pictures[]')->count() === 2);
    expect(Storage::disk('local')->allFiles())->toBe([]);
});

it('keeps nothing that is not a picture', function () {
    $remark = ['way' => 'touch', 'path' => '/'];
    $this->postJson('/corrections', [...$remark, 'message' => '', 'pictures' => []])->assertJsonValidationErrorFor('message');
    $this->postJson('/corrections', [...$remark, 'pictures' => array_fill(0, CorrectionPictures::MOST + 1, correctionPicture())])->assertJsonValidationErrorFor('pictures');
    foreach (['<svg/>', 'data:image/svg+xml;base64,'.base64_encode('<svg/>'), 'data:image/png;base64,'.base64_encode('<?php echo 1;'), 'https://elsewhere.example/a.png'] as $other) {
        $this->postJson('/corrections', [...$remark, 'pictures' => [correctionPicture(), $other]])->assertJsonValidationErrorFor('pictures');
    }

    expect(Correction::query()->count())->toBe(0)->and(Storage::disk('local')->allFiles())->toBe([]);
});

it('checks a correction of a text', function () {
    $this->postJson('/corrections', [...WORDING, 'proposed' => ''])->assertCreated();
    $this->postJson('/corrections', [...WORDING, 'proposed' => 'the button'])->assertJsonValidationErrorFor('proposed');
    $this->postJson('/corrections', [...WORDING, 'was' => ''])->assertJsonValidationErrorFor('was');
    foreach (['https://elsewhere.example', '//elsewhere.example'] as $path) {
        $this->postJson('/corrections', [...WORDING, 'path' => $path])->assertJsonValidationErrorFor('path');
    }
    $this->post('/corrections', WORDING)->assertStatus(415);
    $this->post('/corrections/ask', ['way' => 'keys'])->assertStatus(415);
});

it('does not fill the disk while the console is silent', function () {
    config(['larafoundry-corrections.most' => 3, 'larafoundry-corrections.most_pictured' => 1]);
    $pictured = ['way' => 'touch', 'path' => '/', 'pictures' => [correctionPicture()]];
    $this->postJson('/corrections', $pictured)->assertCreated();
    $this->postJson('/corrections', $pictured)->assertStatus(429);
    $this->actingAs(correctionPerson())->postJson('/corrections', $pictured)->assertCreated(); // guests do not stop the others
    $this->postJson('/corrections', [...WORDING, 'way' => 'touch'])->assertCreated();
    $this->postJson('/corrections', [...WORDING, 'way' => 'touch'])->assertStatus(429);
});

it('stops one who sends without end', function () {
    foreach (range(1, 60) as $i) {
        $this->postJson('/corrections/ask', ['way' => 'keys'])->assertOk();
    }
    $this->postJson('/corrections/ask', ['way' => 'keys'])->assertStatus(429);
});

it('does not let one the console refuses stand in the way of the others', function () {
    $this->postJson('/corrections', [...WORDING, 'proposed' => 'wrong'])->assertCreated();
    $this->postJson('/corrections', WORDING)->assertCreated();
    [$wrong] = Correction::query()->orderBy('id')->pluck('id')->all();
    Http::swap(new Factory);
    Http::fake(['*/rules' => Http::response(correctionRules()), '*' => fn ($request) => Http::response(status: str_contains($request->body(), 'wrong') ? 422 : 201)]);
    Cache::flush();

    $this->artisan('larafoundry:corrections-sync')->assertSuccessful();
    expect(Correction::query()->pluck('id')->all())->toBe([$wrong]);

    $this->travel(31)->days();
    $this->artisan('larafoundry:corrections-sync')->assertSuccessful();
    expect(Correction::query()->count())->toBe(0);
});

it('tells of it on a page only where everybody may', function () {
    Route::get('page', fn () => Blade::render("<main>@larafoundryCorrectionsHint</main> @larafoundryCorrections('program', 'abc')"))->middleware('web');

    $this->get('page')->assertSee('press Ctrl+Enter')->assertDontSee('shift');
    $this->actingAs(correctionPerson())->get('page')->assertSee('<main></main>', false)
        ->assertSee('data-larafoundry-corrections="program"', false)->assertSee('nonce="abc"', false);
});

it('gives the script without a cookie, to be kept forever', function () {
    $answer = $this->get(CorrectionsController::scriptUrl())->assertOk()->assertHeader('Content-Type', 'text/javascript; charset=utf-8');

    expect($answer->headers->getCookies())->toBe([])->and($answer->headers->get('Cache-Control'))->toContain('immutable')
        ->and($answer->getContent())->toContain('setUpCorrections');
});

it('speaks the language of the page', function () {
    $this->postJson('/corrections/ask', ['way' => 'keys', 'lang' => 'uk'])->assertJsonPath('words.send', 'Надіслати');
    // A host's translation older than a word of ours: the word is said in English and is never missing.
    app('translator')->addLines(['corrections.title' => 'Corriger', 'corrections.send' => 'Envoyer'], 'fr', 'larafoundry');
    $this->postJson('/corrections/ask', ['way' => 'keys', 'lang' => 'fr'])->assertJsonPath('words.send', 'Envoyer')->assertJsonPath('words.crop', 'Crop');
    $this->postJson('/corrections/ask', ['way' => 'keys', 'lang' => 'pl'])->assertJsonPath('words.send', 'Send');
    $this->postJson('/corrections/ask', ['way' => 'keys', 'lang' => '../../x'])->assertJsonPath('words.send', 'Send');
    expect(array_keys(trans('larafoundry::corrections', [], 'uk')))->toBe(array_keys(trans('larafoundry::corrections', [], 'en')));
});

it('talks only to a console with https and a key', function (array $change, bool $on) {
    config($change);
    expect(CorrectionRules::enabled())->toBe($on);
})->with([
    [[], true],
    [['larafoundry-corrections.enabled' => false], false],
    [['larafoundry-corrections.console.key' => ''], false],
    [['larafoundry-corrections.console.url' => null], false],
    [['larafoundry-corrections.console.url' => 'http://console.test'], false],
    [['larafoundry-corrections.console.url' => 'http://localhost.evil.test'], false],
    [['larafoundry-corrections.console.url' => 'http://127.0.0.1:8000'], true],
]);

it('puts the exchange on the schedule by itself', function () {
    expect(collect(app(Schedule::class)->events())->pluck('command')->implode(' '))->toContain('larafoundry:corrections-sync');
});
