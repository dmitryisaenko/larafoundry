# Corrections from the pages

A visitor who sees a mistake selects the text and presses Ctrl+Enter, corrects it in a small window and sends it. With
nothing selected the same keys open a window for screenshots and a few words. On a phone it is three fingers held on the
text, or beside it. The core takes what was sent and hands it to a **console**: one place that gathers the corrections of
every project you run and decides who may send what.

The texts themselves are never changed: a correction is a proposal for whoever keeps the site.

## Contents

- [Install](#install)
- [Configuration](#configuration)
- [Who may send](#who-may-send)
- [What is sent, and what never is](#what-is-sent-and-what-never-is)
- [The console](#the-console)
- [Security notes](#security-notes)
- [Testing](#testing)

## Install

The module ships with the core (`src/Corrections/`) and is off. A host needs two things.

**1. The address and the key of the console in `.env`:**

```dotenv
LARAFOUNDRY_CORRECTIONS=true
LARAFOUNDRY_CORRECTIONS_URL=https://console.example.com
LARAFOUNDRY_CORRECTIONS_KEY=the-key-it-gave-to-this-project
```

Then `php artisan config:cache` and `route:cache`: with the module off its routes are not registered at all.
`php artisan larafoundry:corrections-sync` says at once whether the address and the key fit.

**2. A tag in the templates**, before `</body>`:

```blade
{{-- an open page: a landing, a blog, the help --}}
@larafoundryCorrections

{{-- the root template of the Inertia pages, where people's data is shown --}}
@larafoundryCorrections('program')
```

and, where the page may say so (a footer), the hint:

```blade
@larafoundryCorrectionsHint
```

The hint is a `<p class="larafoundry-corrections-hint">` in the words for a computer or for a phone. It appears only where
everybody may correct a text.

The room of the window belongs to the words (v0.62.0). On a phone it takes all that the keyboard leaves of the screen and
the field takes all that is left of the window; Chrome does not tell the styles of a page about its keyboard, so the window
measures it by `visualViewport`.

A screenshot opens over the whole screen at a press (v0.63.0). There it is made larger by two fingers, **marked**, **cropped**
and **numbered**: a press on a place puts the next number there, closes the screenshot at once and begins a line with the same
number in the text, "2. ", where the person goes on writing. The count is one for all the screenshots of a correction and for
what is numbered by hand, so a number means one place. The last thing is taken back by a button or Ctrl+Z, a cropping too.
The frame of the cropping stands there as soon as it is asked for, a tenth from every side (v0.64.0): its edges and corners are
pulled, inside it is moved as a whole. Only "Done" cuts, any other button takes the frame away.
All of it is drawn on the picture before it is sent: neither the server nor the console knows of it.

A program of yours that takes pictures in a window of its own has the same tools (v0.65.0), without the rest of the module:

```js
import { openPicture, pictureOf } from '@dmitryisaenko/larafoundry/resources/js/corrections.js';

const picture = await pictureOf(file); // throws when the file is no picture
if (await openPicture(picture, { words })) picture.data(); // a data: address of the result, webp or jpeg
```

Kept, the same `picture` may be opened again, and what was done is still taken back. `words` are those of
`lang/*/corrections.php`; `next`, `numbered` and `forgotten` tie the numbers to a text of yours.

Whether it went is told by the whole window (v0.66.0): a tick and a few words in place of what was written, for three seconds
or until a press. When it did not go, a red line says why - no connection, too many in a row, or the server - with a button
that sends the same again; what was written stays. Sent twice because the answer was lost, it is still one correction: the
window gives it a `ref`.

There is nothing to build: the script is served by the core at an address that changes with it, so it is the same on the
pages with a bundle and without one. It stands in a shadow root and brings its own look, light or dark after the page.

**A page with a strict policy** needs `script-src 'self'` (or a nonce) and `connect-src 'self'`; styles and images need
nothing. Vite's nonce is taken by itself, another is the second parameter: `@larafoundryCorrections('open', $nonce)`.

The exchange with the console runs every five minutes on the host's schedule by itself, and also after an answer to a
visitor, so a host without a schedule works too, only later.

## Configuration

`php artisan vendor:publish --tag=larafoundry-corrections-config` → `config/larafoundry-corrections.php`.

| Key | Meaning |
|---|---|
| `enabled` | `LARAFOUNDRY_CORRECTIONS`, off by default |
| `console.url` | `https` only, except a console on the same machine |
| `console.key` | the key the console gave to this project |
| `name` | how the project is called in the console; `config('app.name')` by default |
| `disk` | where screenshots wait for the console; never a public disk |
| `most`, `most_pictured` | how many may wait at once: all of them, and those with screenshots of one person |

The words of the windows are `lang/{en,uk}/corrections.php`. Another language is
`lang/vendor/larafoundry/{locale}/corrections.php`; a language without the file gets English, and so does a single word the
file does not have.

## Who may send

It is set in the console, the project keeps the last answer. **Until the console has answered once, nobody may.**

For a guest and for a signed-in person apart, and for a text and for pictures apart:

- **everybody** or nobody - Ctrl+Enter, or three fingers on a phone;
- beside it, **whoever knows the secret**, on a computer and on a phone separately. On a computer the secret is another
  combination of keys (`ctrl+shift+Enter`, `ctrl+alt+KeyK`); on a phone it is the three fingers themselves, which nothing
  on the page tells of.

An operator signed in as somebody else (`ActingAsSomeoneElse`, see [admin-users.md](admin-users.md)) may do everything.
What they send is marked as an operator's, with the account they were in, and never as that person's own.

One of us - by the secret or as an operator - is also asked how soon it is to be done: normal, important, urgent. It is
normal until another is chosen, so it takes one button of the window (v0.62.0).

## What is sent, and what never is

Always: the page - its address, the route and the controller behind it, the component when Inertia draws it - and how it
looked: the size of the window, the density of the screen, the theme, the language, how far it was scrolled, the browser. That
is what a screenshot does not tell. And who sent it, when signed in.

On an open page also the text, 200 characters around it and the heading above.

In the program (`'program'`) the page is full of people's data, so nothing is taken from around the text: its place is told
by the phrase of the program it is a part of, and a heading is named only when it is one of those phrases. Of a visitor the
address goes without the ids, without the keys of private links (20 letters and digits or more) and without the values after
`?`; one of us sends it whole. Articles of the help (`.help-text`) are taken as on an open page. Under three fingers only a phrase of the program is taken for a text.

What a person selects or photographs themselves is sent as it is.

## The console

Any application that answers two addresses. Every request carries `X-Corrections-Key`, `X-Corrections-Name` (URL-encoded)
and `X-Corrections-Site`.

**`GET /api/corrections/rules`** - who may send. Whatever is missing or is not `true` is a no.

```json
{
  "guest": {"text": {"all": true, "computer": true, "phone": true}, "pictures": {"all": false, "computer": true, "phone": true}},
  "user":  {"text": {"all": false, "computer": true, "phone": true}, "pictures": {"all": false, "computer": true, "phone": true}},
  "combination": "ctrl+shift+Enter"
}
```

The combination is `ctrl`, then `alt` and/or `shift`, then `Enter`, `KeyA`-`KeyZ` or `Digit0`-`Digit9` - the key, not the
letter, so the layout does not matter. Choose one the browsers do not use: with `Enter` nothing is in the way.

**`POST /api/corrections`** - one correction, `multipart/form-data`: `body` (JSON) and up to five `pictures[]` (webp).

| Field of `body` | |
|---|---|
| `ref` | a UUID; the same correction may come twice when an answer was lost |
| `site`, `path`, `query` | the address of the page |
| `route`, `action`, `component` | what draws it: the name of the route, the controller, the Inertia page |
| `place` | the heading in sight |
| `screen`, `browser`, `lang` | how it looked |
| `was`, `proposed`, `text_before`, `text_after` | a text; an empty `proposed` means to take it out |
| `message` | a remark; then there is no `was` |
| `who` | `guest`, `user` or `operator` |
| `person` | `{id, name, email}` of the account, `null` for a guest |
| `way`, `known` | `keys`, `touch` or `code`; whether it is one of us |
| `tag` | `normal`, `important` or `urgent` |
| `sent_at` | ISO 8601 |

A 2xx answer means it is taken, and the project forgets it. `422` means it is wrong: it is not in the way of the others and
is dropped after 30 days. After anything else it stays and is sent again.

## Security notes

- The rules are checked on the server at every request; the page only asks. It holds neither the rules nor the secret.
- The phone's gesture is a secret from people, not from programs: a script can say it was three fingers. What stops a
  script are the limits - 60 requests a minute and 400 an hour from one network - and the ceilings on what may wait.
- The two addresses take no CSRF token, an open page may stand for days. They take JSON only, which another site cannot send.
- A screenshot is drawn anew before it is kept, waits on a private disk, has no address, and goes as soon as the console
  has it.
- The key is sent to the configured address only: redirects are not followed.

## Testing

`tests/Feature/Corrections` (Pest) and `tests-js/corrections.spec.js` (vitest). In a host, `Http::fake()` the console and
call `app(CorrectionRules::class)->keep([...])` to set who may send.
