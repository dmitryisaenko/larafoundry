/**
 * Corrections from the pages (v0.61.0): another wording for a selected text or, with nothing selected, screenshots with
 * a few words. On a computer Ctrl+Enter (Cmd+Enter on a Mac), on a phone three fingers held on the text or beside it.
 * A screenshot opens over the whole screen, where it is marked, cropped and numbered (v0.63.0).
 * Whether it was sent is told by the whole window, and what was not sent is sent again by one press (v0.66.0).
 *
 * It is loaded by a tag of its own (@larafoundryCorrections, Corrections/Support/CorrectionsOnPage.php) and not from the
 * bundle, so that it is the same on the pages with a bundle and without one. Hence no imports, no build, and a window that
 * carries its own look: it stands in a shadow root, where the styles of the page do not reach. No `style` attributes and
 * no `<img>` in it: a strict policy of a page would stop them without a word.
 *
 * Whether the person may send is asked from the server at the moment they try, so the page holds neither the rules nor the
 * secret combination: any other combination with Shift or Alt is asked about too. A refusal shows nothing.
 *
 * In the program the page is full of people's data. There nothing is taken from around the selection: where the text stands
 * is told by the phrase of the program it is a part of (i18n/index.js gives them), and a heading is named only when it is
 * one of them. The server cuts the ids out of the address, but not for one of us. Only the help is taken as on the open pages, its articles are ours.
 */
const LONGEST = 3000;
const NEARBY = 200;
// The same numbers as in Corrections/Support/CorrectionPictures.php.
const MOST_PICTURES = 5;
const LONGEST_PICTURE = 1_500_000;
const POINTS = 12_000_000;
// Tried on a phone on 30.12.2026: two fingers held came by themselves while the page was scrolled, three never did.
const HOLD = 600;
const DRIFT = 24;
const BLOCKS = 'p, li, h1, h2, h3, h4, dt, dd, td, th, figcaption, blockquote, summary, label, a, button';
// Seen on a light screenshot and on a dark one, and the letters under the marker stay legible.
const MARKER = { colour: '#ffc800', strength: 0.45, width: 20 };
const NUMBER = { colour: '#d3203f', radius: 15 };
// The frame of the cropping, in shares of the picture: how it stands when it comes; and how near to its edge a finger takes it, in points of the screen.
const FRAME = { x: 0.1, y: 0.1, width: 0.8, height: 0.8 };
const GRIP = 30;
const NARROWEST = 40;
// How long "sent" stays by itself.
const THANKS = 3000;
const FIELDS = 'input, textarea, select, [contenteditable]';

const plain = (text) => text.replace(/\s+/g, ' ');

const phrasesOf = (program) => (program ? Object.values(globalThis.laraFoundryPhrases?.() ?? {}).filter((phrase) => typeof phrase === 'string') : null);

const isPhrase = (text, phrases) => phrases.some((phrase) => plain(phrase).trim().toLowerCase() === plain(text).trim().toLowerCase());

const seen = (el) => el.getClientRects().length > 0;

/** The heading a person looks at: of the window that is open, otherwise the last one above the middle of the screen. */
function headingInSight(program) {
    const opened = [...document.querySelectorAll('dialog[open], [role=dialog]')].filter(seen).at(-1);
    const phrases = phrasesOf(program);
    const heading = [...(opened ?? document).querySelectorAll('h1, h2, h3')]
        .filter((h) => seen(h) && (opened || h.getBoundingClientRect().top < innerHeight / 2) && (!program || isPhrase(h.textContent, phrases))).at(-1);

    return plain(heading?.textContent ?? '').trim().slice(0, 255);
}

/** The phrase of the program with these words: the one that is all that stands there, otherwise the shortest. */
function phraseWith(was, whole, phrases) {
    const [part, all] = [plain(was).toLowerCase(), plain(whole).trim().toLowerCase()];
    const found = phrases.map(plain).filter((phrase) => phrase.toLowerCase().includes(part));

    return found.find((phrase) => phrase.toLowerCase() === all) ?? found.sort((a, b) => a.length - b.length)[0] ?? '';
}

/** The text of the range and where it stands. */
function placed(range, was, program) {
    const node = range.commonAncestorContainer;
    const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    const block = element.closest(BLOCKS) ?? element;
    const article = program && element.closest('.help-text');
    if (program && !article) {
        const phrase = phraseWith(was, block.textContent, phrasesOf(program));
        const at = phrase.toLowerCase().indexOf(plain(was).toLowerCase());

        return {
            place: headingInSight(program),
            text_before: phrase.slice(0, Math.max(0, at)).slice(-NEARBY), was, text_after: phrase ? phrase.slice(at + plain(was).length).slice(0, NEARBY) : '',
        };
    }

    const [before, after] = [document.createRange(), document.createRange()];
    before.selectNodeContents(block);
    before.setEnd(range.startContainer, range.startOffset);
    after.selectNodeContents(block);
    after.setStart(range.endContainer, range.endOffset);

    // A double click takes the space after the word too, and `was` goes without it.
    const [, lead, trail] = range.toString().match(/^(\s*)[^]*?(\s*)$/);

    // The last heading that begins before the selection does.
    const heading = [...(article || document).querySelectorAll('h1, h2, h3')].filter((h) => range.comparePoint(h, 0) < 0 || h.contains(range.startContainer)).at(-1);
    const place = element.closest('header') ? 'header' : element.closest('footer') ? 'footer' : plain(heading?.textContent ?? '').trim();

    return { place: place.slice(0, 255), text_before: plain(before + lead).slice(-NEARBY), was, text_after: plain(trail + after).slice(0, NEARBY) };
}

/** What is selected on the page, or null. */
export function selected(program) {
    const selection = getSelection();
    const was = selection.toString().trim();

    return was && selection.rangeCount && was.length <= LONGEST ? placed(selection.getRangeAt(0), was, program) : null;
}

/** The text under the fingers, or null: an empty place, a field, and in the program whatever is not a phrase of ours. */
export function touched(x, y, program) {
    const under = document.elementFromPoint(x, y);
    const block = under?.closest(FIELDS) ? null : under?.closest(BLOCKS);
    const was = (block?.innerText ?? block?.textContent ?? '').trim();
    if (!was || was.length > LONGEST) return null;
    if (program && !block.closest('.help-text') && !isPhrase(was, phrasesOf(program))) return null;
    const range = document.createRange();
    range.selectNodeContents(block);

    return placed(range, was, program);
}

/** Which page it was and how it looked: whatever helps to open the same and to find what draws it. */
const surroundings = (program) => ({
    path: location.pathname, query: (location.search + location.hash).slice(0, 1000), program,
    component: String(globalThis.laraFoundryPage?.() ?? '').slice(0, 255), // of Inertia, `Orders/Show`
    screen: [`${innerWidth}×${innerHeight}`, `@${Math.round(devicePixelRatio * 100) / 100}x`, isDark() ? 'dark' : 'light', `scrolled ${Math.round(scrollY)} of ${Math.max(0, document.documentElement.scrollHeight - innerHeight)}`].join(', '),
    lang: document.documentElement.lang.slice(0, 10),
});

/** Every site marks its dark theme in its own way; what it paints the page with is the same for all. */
function isDark() {
    for (const el of [document.body, document.documentElement]) {
        const [r, g, b, a = 1] = (getComputedStyle(el).backgroundColor.match(/^rgba?\(([^)]+)\)/)?.[1] ?? '0 0 0 0').split(/[\s,/]+/).map(Number);
        if (a > 0.5) return (r * 299 + g * 587 + b * 114) / 1000 < 110;
    }

    return document.documentElement.classList.contains('dark');
}

const LOOK = `
:host { all: initial; }
dialog { --room: 100dvh; --from: 0px; --ground: #fff; --ink: #17203a; --soft: #56607a; --line: #c9d1e2; --field: #fff; --quiet: #f2f4f9; --main: #2f55c8; --on-main: #fff; --good: #1a7f4b; --bad: #c62f3b; --bad-ground: #fdecee;
    box-sizing: border-box; width: min(36rem, calc(100vw - 1.5rem)); max-height: calc(var(--room) - 1.5rem); margin: auto; padding: 0; overflow-y: auto; border: 1px solid var(--line); border-radius: 16px;
    background: var(--ground); color: var(--ink); box-shadow: 0 20px 60px rgb(0 0 0 / .3); font: 16px/1.5 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; text-align: start; }
dialog.dark { --ground: #1b2233; --ink: #eef1f8; --soft: #a9b3c9; --line: #3a4560; --field: #141a28; --quiet: #242d42; --main: #8fb0ff; --on-main: #0d1a3d; --good: #4cc38a; --bad: #ff8a93; --bad-ground: #43222b; color-scheme: dark; }
dialog::backdrop { background: rgb(0 0 0 / .5); }
* { box-sizing: border-box; }
dialog.phone { width: calc(100vw - 1rem); height: calc(var(--room) - 1rem); max-height: none; margin: calc(var(--from) + .5rem) auto 0; }
form { display: flex; flex-direction: column; gap: 12px; padding: 18px 20px 20px; }
.phone form { min-height: 100%; gap: 8px; padding: 12px; }
header, .end { display: flex; align-items: center; gap: 8px; }
header { justify-content: space-between; }
h2, p, fieldset { margin: 0; padding: 0; border: 0; }
h2 { font-size: 18px; line-height: 1.3; font-weight: 600; }
button { min-height: 44px; border: 0; border-radius: 10px; font: inherit; color: inherit; cursor: pointer; }
.close { flex: none; width: 44px; margin: -6px -10px -6px 0; background: none; font-size: 26px; line-height: 1; color: var(--soft); }
.send { flex: none; margin-left: auto; padding: 0 20px; background: var(--main); color: var(--on-main); font-weight: 600; }
.phone .send { padding: 0 14px; }
.send:disabled { opacity: .5; cursor: default; }
:is(button, textarea):focus-visible, :is(.add, .tags label):focus-within { outline: 2px solid var(--main); outline-offset: 2px; }
.name, .outcome, .tip { padding: 0; font-size: 15px; color: var(--soft); }
.outcome { color: var(--ink); }
.outcome:empty, [hidden] { display: none !important; }
.failed { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 10px 12px; border: 2px solid var(--bad); border-radius: 10px; background: var(--bad-ground); }
.failed p { flex: 1 1 12rem; font-weight: 600; }
.again { flex: none; padding: 0 16px; background: var(--bad); color: var(--ground); font-weight: 600; }
.sent { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; padding: 32px 20px 24px; text-align: center; cursor: pointer; }
.phone .sent { min-height: 100%; }
.sent svg { width: 88px; height: 88px; fill: none; stroke: var(--good); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.sent p { font-size: 20px; line-height: 1.35; font-weight: 600; }
.sent button { padding: 0 24px; border: 1px solid var(--line); background: none; }
.was { max-height: 25dvh; margin-top: 4px; padding: 8px 12px; overflow-y: auto; border-radius: 10px; background: var(--quiet); white-space: pre-line; overflow-wrap: anywhere; }
.phone .was { max-height: 5.5rem; }
textarea { display: block; width: 100%; min-height: 9rem; max-height: 45dvh; padding: 8px 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--field); color: var(--ink); font: inherit; font-size: 16px; resize: vertical; field-sizing: content; }
textarea::placeholder { color: var(--soft); opacity: 1; }
textarea.over { border: 2px dashed var(--main); }
.phone textarea { flex: 1 0 6rem; height: 0; min-height: 6rem; max-height: none; resize: none; field-sizing: fixed; }
.add, .soon { display: flex; align-items: center; min-height: 44px; padding: 0 12px; border: 1px solid var(--line); border-radius: 10px; background: none; font-size: 15px; white-space: nowrap; cursor: pointer; }
.what::after { content: ':'; }
.add span { margin-left: 5px; }
.add svg { display: none; width: 22px; height: 22px; margin-left: 4px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.phone .add { padding: 0 10px; }
.phone .add svg { display: block; }
.phone .add span { display: none; }
.phone .soon { min-width: 0; padding: 0 10px; text-align: start; line-height: 1.25; }
.phone .said { display: grid; min-width: 0; }
.phone .what { overflow: hidden; font-size: 12px; font-weight: 400; color: var(--soft); text-overflow: ellipsis; }
.phone .what::after { content: none; }
.soon::after { content: ''; width: 6px; height: 6px; margin: -3px 2px 0 9px; border: solid var(--soft); border-width: 0 2px 2px 0; transform: rotate(45deg); }
.soon[aria-expanded=true]::after { margin-top: 4px; transform: rotate(225deg); }
.soon.chosen { border-color: var(--main); font-weight: 600; }
input { position: absolute; width: 1px; height: 1px; opacity: 0; }
.pictures { display: flex; flex: none; gap: 14px; padding: 8px 8px 0 0; overflow-x: auto; }
.pictures:empty { display: none; }
.picture { position: relative; flex: none; }
/* Twice as large as they were till v0.64.0, but not from the room of the words: a keyboard leaves half of the screen. */
.picture canvas { display: block; min-width: 3rem; max-width: 16rem; height: clamp(4rem, calc((var(--room) - 20rem) / 2), 8rem); object-fit: cover; object-position: top; border: 1px solid var(--line); border-radius: 8px; }
.open { position: relative; display: block; min-height: 0; padding: 0; background: none; cursor: zoom-in; }
.away { position: absolute; top: -8px; right: -10px; width: 28px; min-height: 28px; padding: 0; border: 1px solid var(--line); border-radius: 50%; background: var(--ground); font-size: 17px; line-height: 1; }
.tags { display: flex; flex-wrap: wrap; gap: 6px; font-size: 15px; }
.tags label { display: flex; align-items: center; min-height: 44px; padding: 0 11px; border: 1px solid var(--line); border-radius: 10px; color: var(--ink); cursor: pointer; }
.tags label:has(:checked) { border-color: var(--main); background: var(--main); color: var(--on-main); font-weight: 600; }
.open::after { content: '✎'; position: absolute; right: 3px; bottom: 3px; width: 22px; height: 22px; border-radius: 6px; background: rgb(0 0 0 / .65); color: #fff; font-size: 14px; line-height: 22px; text-align: center; pointer-events: none; }
.view { width: 100%; max-width: none; height: 100dvh; max-height: none; margin: 0; border: 0; border-radius: 0; background: rgb(0 0 0 / .9); color: #fff; overflow: hidden; }
.view[open] { display: flex; flex-direction: column; }
.stage { position: relative; display: flex; flex: 1; min-height: 0; overflow: auto; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
.stage, .stage * { touch-action: pan-x pan-y; }
.stage.drawing, .stage.drawing * { touch-action: none; cursor: crosshair; }
.paper { position: relative; flex: none; margin: auto; overflow: hidden; }
.paper canvas { display: block; cursor: zoom-in; }
.trace { position: absolute; inset: 0; width: 100%; height: 100%; fill: none; stroke: ${MARKER.colour}; opacity: ${MARKER.strength}; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; }
.frame { position: absolute; outline: 1px solid #fff; box-shadow: 0 0 0 9999px rgb(0 0 0 / .6); pointer-events: none; }
.frame i { position: absolute; width: 24px; height: 24px; border: 0 solid #fff; filter: drop-shadow(0 0 1px rgb(0 0 0 / .8)); }
.frame [class*=n] { top: 0; border-top-width: 5px; }
.frame [class*=s] { bottom: 0; border-bottom-width: 5px; }
.frame [class*=w] { left: 0; border-left-width: 5px; }
.frame [class*=e] { right: 0; border-right-width: 5px; }
.frame :is(.n, .s) { left: calc(50% - 12px); }
.frame :is(.w, .e) { top: calc(50% - 12px); }
.stage[data-grip] :is(.paper, canvas) { cursor: move; }
.stage[data-grip=''], .stage[data-grip=''] * { cursor: default; }
.stage:is([data-grip=n], [data-grip=s]), .stage:is([data-grip=n], [data-grip=s]) * { cursor: ns-resize; }
.stage:is([data-grip=w], [data-grip=e]), .stage:is([data-grip=w], [data-grip=e]) * { cursor: ew-resize; }
.stage:is([data-grip=nw], [data-grip=se]), .stage:is([data-grip=nw], [data-grip=se]) * { cursor: nwse-resize; }
.stage:is([data-grip=ne], [data-grip=sw]), .stage:is([data-grip=ne], [data-grip=sw]) * { cursor: nesw-resize; }
.how { position: absolute; right: 0; bottom: 76px; left: 0; width: fit-content; max-width: calc(100vw - 24px); margin: 0 auto; padding: 6px 14px; border-radius: 10px; background: rgb(0 0 0 / .75); font-size: 15px; text-align: center; pointer-events: none; }
.how:empty { display: none; }
.bar { display: flex; flex: none; justify-content: center; gap: 4px; padding: 6px 6px max(6px, env(safe-area-inset-bottom)); background: #10141f; }
.bar button { display: grid; flex: 1 1 0; place-items: center; min-width: 0; max-width: 7.5rem; min-height: 54px; padding: 4px 0; background: none; font-size: 12px; line-height: 1.2; }
.bar button > span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bar svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.bar .next { width: 24px; height: 24px; border-radius: 50%; background: ${NUMBER.colour}; font-size: 14px; font-weight: 700; line-height: 24px; text-align: center; }
.bar button:disabled { opacity: .35; cursor: default; }
.bar [aria-pressed=true] { background: #fff; color: #10141f; }
.bar .next { color: #fff; }
.bar .done { background: #2f55c8; }
.bar button:focus-visible { outline-color: #fff; outline-offset: -2px; }
`;

function element(name, className, ...children) {
    const el = document.createElement(name);
    if (className) el.className = className;
    el.append(...children);

    return el;
}

function drawing(...lines) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    for (const line of lines) {
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', line);
        svg.append(path);
    }

    return svg;
}

/**
 * How soon it is to be done: only for one of us. The choice is `normal` until another is made, so it takes one button and
 * opens at a press: the room is for the words.
 */
function tags(words) {
    const now = element('span');
    const button = element('button', 'soon', element('span', 'said', element('span', 'what', words.tag), ' ', now));
    button.type = 'button';
    const choices = ['normal', 'important', 'urgent'].map((tag) => {
        const radio = element('input');
        Object.assign(radio, { type: 'radio', name: 'tag', value: tag, checked: tag === 'normal' });
        radio.addEventListener('change', () => name(tag));
        // At a press and not at `change`: the one already chosen closes the list too, and the arrows of the keyboard do not.
        radio.addEventListener('click', (e) => { if (e.detail || e.pointerType) open(false); });

        return element('label', '', radio, words[tag]);
    });
    const list = element('fieldset', 'tags', ...choices);
    list.setAttribute('aria-label', words.tag);
    const name = (tag) => {
        now.textContent = words[tag].toLowerCase();
        button.classList.toggle('chosen', tag !== 'normal');
    };
    const open = (yes) => {
        list.hidden = !yes;
        button.setAttribute('aria-expanded', String(yes));
    };
    button.addEventListener('click', () => open(list.hidden));
    name('normal');
    open(false);

    return { button, list };
}

/** The window stands in what the keyboard of a phone leaves of the screen: Chrome does not tell the page's styles of it. */
function keepInSight(dialog) {
    const seenNow = globalThis.visualViewport;
    if (!seenNow) return;
    const fit = () => {
        const plainly = Math.abs(seenNow.scale - 1) < 0.01; // otherwise the person has zoomed in and moves about themselves
        dialog.style.setProperty('--room', `${Math.round(seenNow.height * seenNow.scale)}px`);
        dialog.style.setProperty('--from', `${plainly ? Math.max(0, Math.round(seenNow.offsetTop)) : 0}px`);
    };
    fit();
    for (const name of ['resize', 'scroll']) seenNow.addEventListener(name, fit);
    dialog.addEventListener('close', () => { for (const name of ['resize', 'scroll']) seenNow.removeEventListener(name, fit); });
}

/** A place for our windows where the styles of the page do not reach. */
function ownRoot() {
    const host = document.createElement('div');
    host.lang = document.documentElement.lang;
    const root = host.attachShadow({ mode: 'open' });
    const look = new CSSStyleSheet();
    look.replaceSync(LOOK);
    root.adoptedStyleSheets = [look];
    // From outside every key pressed in the window comes from a plain element: the shortcuts of the page would take the letters.
    for (const name of ['keydown', 'keyup', 'keypress']) host.addEventListener(name, (e) => e.stopPropagation());

    return { host, root };
}

/** It is sent, and the whole window says so instead of what was written. It closes by itself or by a press anywhere. */
function thank(dialog, form, thanks, closing) {
    const close = element('button', '', closing);
    close.type = 'button';
    const told = element('div', 'sent', drawing('M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19z', 'm7.5 12.500 3 3 6-6.500'), element('p', '', thanks), close);
    told.setAttribute('role', 'alert');
    told.addEventListener('click', () => dialog.close());
    // Sent by Ctrl+Enter, the key may still be down.
    close.addEventListener('keydown', (e) => { if (e.repeat) e.preventDefault(); });
    form.replaceWith(told);
    dialog.setAttribute('aria-label', thanks);
    close.focus();
    setTimeout(() => dialog.close(), THANKS);
}

/**
 * @param {{at: string, program: boolean, words: object, title: string, thanks: string, known: boolean, content: Node[], tools?: Node[], collect: () => object|string}} given
 *   `collect` gives what is to be sent, or why there is nothing to send; `tools` stand in the last row, before the sending
 */
function openWindow({ at, program, words, way, title, thanks, known, content, tools = [], collect }) {
    const close = element('button', 'close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', words.close);
    const page = surroundings(program); // before the window: it may move the page
    const outcome = element('p', 'outcome');
    outcome.setAttribute('role', 'status');
    const why = element('p');
    const failed = element('div', 'failed', why, element('button', 'again', words.again)); // its button sends the form, as the one below does
    failed.hidden = true;
    failed.setAttribute('role', 'alert');
    const send = element('button', 'send', words.send);
    const soon = known ? tags(words) : null;
    const form = element('form', '', element('header', '', element('h2', '', title), close), ...content, outcome, failed, ...(soon ? [soon.list] : []), element('div', 'end', ...tools, ...(soon ? [soon.button] : []), send));
    const phone = way.way === 'touch';
    const dialog = element('dialog', [isDark() && 'dark', phone && 'phone'].filter(Boolean).join(' '), form);
    dialog.setAttribute('aria-label', title);

    const { host, root } = ownRoot();
    host.dataset.correctionsWindow = '';
    root.append(dialog);

    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => host.remove());
    dialog.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return;
        e.preventDefault();
        form.requestSubmit(send);
    });
    // The same sent again - the answer was lost on the way - is one correction and not two.
    let [ref, last] = [];
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (send.disabled) return;
        failed.hidden = true;
        const body = collect();
        if (typeof body === 'string') {
            outcome.textContent = body;

            return;
        }
        send.disabled = true;
        outcome.textContent = '';
        const tag = new FormData(form).get('tag');
        const sent = { ...body, ...page, ...(tag ? { tag } : {}) };
        const now = JSON.stringify(sent);
        if (now !== last) [ref, last] = [crypto.randomUUID?.(), now]; // a page without https has none, and goes without
        try {
            const answer = await post(at, { ...sent, ...(ref ? { ref } : {}) });
            if (!answer.ok) throw answer;
            thank(dialog, form, thanks, words.close);
        } catch (error) { // what is typed stays
            why.textContent = { undefined: words.offline, 429: words.many }[error.status] ?? words.failed;
            failed.hidden = false;
            send.disabled = false;
            failed.scrollIntoView({ block: 'nearest' });
        }
    });

    document.body.append(host);
    if (phone) keepInSight(dialog);
    dialog.showModal();

    return { dialog, say: (text) => { outcome.textContent = text; } };
}

const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });

/** Its name stands in it while it is empty: a line above would take from the text. */
function field(name) {
    const area = element('textarea');
    area.maxLength = 5000;
    area.placeholder = name;
    area.setAttribute('aria-label', name);

    return area;
}

/** Another wording for the text. */
function wording(given, correction) {
    const { words, way } = given;
    const area = field(words.proposed);
    area.value = correction.was;
    openWindow({
        ...given, title: words.title, thanks: words.sent,
        content: [element('div', '', element('p', 'name', words.was), element('p', 'was', correction.was)), element('p', 'name', words.proposed), area],
        collect: () => (area.value.trim() === correction.was ? words.same : { ...way, ...correction, proposed: area.value.trim() }),
    });
    area.focus();
    // A word is typed anew, in a long text a letter is put right: there the first key must not wipe it all.
    if (correction.was.length <= 40) area.select();
    else area.setSelectionRange(area.value.length, area.value.length);
}

/** Drawn anew on a canvas of its own, that many times larger or smaller. */
function drawnAnew(image, scale) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(image.width * scale));
    canvas.height = Math.max(1, Math.floor(image.height * scale));
    const paint = canvas.getContext('2d');
    paint.fillStyle = '#fff'; // a transparent picture would turn black in JPEG
    paint.fillRect(0, 0, canvas.width, canvas.height);
    paint.drawImage(image, 0, 0, canvas.width, canvas.height);

    return canvas;
}

/** The picture as it is sent: small enough for the server, large enough to read the letters on it. */
function lettersOf(canvas) {
    for (let scale = 1; ; scale *= 0.75) {
        const drawn = scale === 1 ? canvas : drawnAnew(canvas, scale);
        for (const [kind, quality] of [['webp', 0.92], ['jpeg', 0.85], ['jpeg', 0.7]]) { // Safari draws no webp and gives a PNG
            const data = drawn.toDataURL(`image/${kind}`, quality);
            if (data.length <= LONGEST_PICTURE) return data;
        }
    }
}

/**
 * A screenshot and what is done to it: `{line, width}` of the marker, `{number, at, radius}`, `{crop}`. All in the points of
 * the screenshot as it came, so each may be taken back, whatever was done after. Throws when the file is no picture.
 */
export async function pictureOf(file) {
    const image = await createImageBitmap(file);
    const canvas = drawnAnew(image, Math.min(1, Math.sqrt(POINTS / (image.width * image.height))));
    const marks = [];
    let clean = null; // as it came; made at the first mark, a picture nobody draws on needs no second canvas
    let data = null;
    const kept = () => marks.filter((mark) => mark.crop).at(-1)?.crop ?? { x: 0, y: 0, width: (clean ?? canvas).width, height: (clean ?? canvas).height };

    function draw() {
        const { x, y, width, height } = kept();
        Object.assign(canvas, { width, height });
        const paint = canvas.getContext('2d');
        paint.translate(-x, -y);
        paint.drawImage(clean, 0, 0);
        for (const mark of marks) {
            if (mark.line) drawLine(paint, mark);
            if (mark.number) drawNumber(paint, mark);
        }
        data = null;
    }

    return {
        canvas, marks, kept,
        add(mark) {
            clean ??= drawnAnew(canvas, 1);
            marks.push(mark);
            draw();
        },
        undo() {
            const last = marks.pop();
            if (last) draw();

            return last;
        },
        data: () => (data ??= lettersOf(canvas)),
    };
}

/** One path at once: drawn piece by piece the marker would be darker where the pieces meet. */
function drawLine(paint, { line, width }) {
    paint.save();
    Object.assign(paint, { globalAlpha: MARKER.strength, strokeStyle: MARKER.colour, lineWidth: width, lineCap: 'round', lineJoin: 'round' });
    paint.beginPath();
    line.forEach(([x, y], n) => (n ? paint.lineTo(x, y) : paint.moveTo(x, y)));
    if (line.length === 1) paint.lineTo(...line[0]); // a dot
    paint.stroke();
    paint.restore();
}

function drawNumber(paint, { number, at: [x, y], radius }) {
    paint.save();
    paint.beginPath();
    paint.arc(x, y, radius, 0, Math.PI * 2);
    Object.assign(paint, { fillStyle: NUMBER.colour, strokeStyle: '#fff', lineWidth: radius / 7, font: `700 ${radius * (number > 9 ? 1.05 : 1.3)}px system-ui, sans-serif`, textAlign: 'center', textBaseline: 'middle' });
    paint.fill();
    paint.stroke();
    paint.fillStyle = '#fff';
    paint.fillText(String(number), x, y + radius * 0.08);
    paint.restore();
}

const within = (n, least, most) => Math.min(Math.max(n, least), most);

/**
 * A picture over the whole screen. With no tool chosen a press shows it in its own size at that spot and back; two fingers
 * make it larger with a tool too. The canvas itself goes there and returns.
 *
 * A number closes the picture at once: its line in the text is waiting. The tool stays chosen for the next one.
 *
 * The frame of the cropping stands there as soon as it is asked for (v0.64.0): its edges and corners are pulled, inside it is
 * moved as a whole. Two steps, and nothing is cut without the second: only Done cuts, any other button takes the frame away.
 *
 * @param {{words: object, root: ShadowRoot, tools: {chosen: string|null}, next: () => number, numbered: (n: number) => void, forgotten: (n: number) => void}} given
 */
function look(picture, { words, root, tools, next, numbered, forgotten }) {
    const { canvas } = picture;
    const from = canvas.parentElement;
    const trace = drawing('');
    trace.removeAttribute('viewBox'); // it is drawn in the points of the screen
    trace.setAttribute('class', 'trace');
    const frame = element('div', 'frame', ...['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((side) => element('i', side)));
    const paper = element('div', 'paper', canvas, trace, frame);
    const stage = element('div', 'stage', paper);
    const how = element('p', 'how');
    how.setAttribute('role', 'status');
    const count = element('span', 'next');

    const button = (name, icon, press) => {
        const made = element('button', name, icon, element('span', '', words[name]));
        made.type = 'button';
        made.addEventListener('click', press);

        return made;
    };
    const tool = (name, icon) => button(name, icon, () => choose(tools.chosen === name ? null : name));
    const buttons = {
        marker: tool('marker', drawing('m9 14 7.5-9.5 4 3L13 17z', 'm9 14-1.5 4 1.5 1 4-2', 'M3 21h9')),
        crop: tool('crop', drawing('M7 2v15h15', 'M2 7h15v15')),
        number: tool('number', count),
    };
    const undo = button('undo', drawing('m8 5-4 4 4 4', 'M4 9h10a5 5 0 0 1 0 10h-3'), takeBack);
    const bar = element('div', 'bar', ...Object.values(buttons), undo, button('done', drawing('m5 12.5 4.5 4.5L19 7.5'), () => (framed ? cut() : view.close())));
    const view = element('dialog', 'view', stage, how, bar);
    view.setAttribute('aria-label', words.added);

    let framed = null; // the frame while it is there, 0 to 1 of the picture
    function choose(name) {
        if (name !== 'crop') framed = null;
        else if (!framed) {
            framed = { ...FRAME };
            show(0); // all of it is in sight
        }
        tools.chosen = name;
        for (const [its, one] of Object.entries(buttons)) one.setAttribute('aria-pressed', String(its === name));
        stage.classList.toggle('drawing', name !== null);
        if (name === 'crop') stage.dataset.grip = '';
        else delete stage.dataset.grip;
        place();
        how.textContent = name ? words[`${name}_how`] : '';
        count.textContent = next();
        undo.disabled = !picture.marks.length;
    }

    // How many points of the screen one point of the picture takes.
    let scale = 1;
    const whole = () => Math.min(1, stage.clientWidth / canvas.width, stage.clientHeight / canvas.height) || 1;
    /** That large, with the spot of the picture (0 to 1) at the place of the stage. */
    function show(wanted, [x, y] = [0.5, 0.5], [left, top] = [stage.clientWidth / 2, stage.clientHeight / 2]) {
        scale = within(wanted, whole(), Math.max(2, whole() * 4));
        canvas.style.width = `${canvas.width * scale}px`;
        canvas.style.height = `${canvas.height * scale}px`;
        stage.scrollLeft = paper.offsetLeft + x * paper.offsetWidth - left;
        stage.scrollTop = paper.offsetTop + y * paper.offsetHeight - top;
        place();
    }
    function place() {
        frame.hidden = !framed;
        if (!framed) return;
        const [w, h] = [canvas.width * scale, canvas.height * scale];
        Object.assign(frame.style, { left: `${framed.x * w}px`, top: `${framed.y * h}px`, width: `${framed.width * w}px`, height: `${framed.height * h}px` });
    }
    function cut() {
        const { x, y, width, height } = framed;
        choose(null);
        if (width > 0.999 && height > 0.999) return; // all of it stays
        const [left, top] = pointOf([x, y]).map(Math.floor);
        picture.add({ crop: { x: left, y: top, width: Math.max(1, Math.round(width * canvas.width)), height: Math.max(1, Math.round(height * canvas.height)) } });
        undo.disabled = false;
        show(0);
    }
    /** Where on the paper that is, 0 to 1. */
    const spot = (x, y) => {
        const box = paper.getBoundingClientRect();

        return [within((x - box.left) / box.width, 0, 1), within((y - box.top) / box.height, 0, 1)];
    };
    const onStage = (x, y) => {
        const box = stage.getBoundingClientRect();

        return [x - box.left, y - box.top];
    };
    const pointOf = ([x, y]) => {
        const kept = picture.kept();

        return [kept.x + x * kept.width, kept.y + y * kept.height];
    };

    /** What of the frame is under the finger: a corner or an edge by its sides (`nw`, `s`), `move` inside it, '' beside it. */
    function gripAt(clientX, clientY) {
        const box = paper.getBoundingClientRect();
        const side = (at, from, size, names) => {
            const near = Math.min(GRIP, size / 3); // a small frame is still moved by its middle
            const [first, last] = [at - from, at - from - size];
            if (first < -GRIP || last > GRIP) return null;

            return first < near ? names[0] : last > -near ? names[1] : '';
        };
        const across = side(clientX - box.left, framed.x * box.width, framed.width * box.width, 'we');
        const down = side(clientY - box.top, framed.y * box.height, framed.height * box.height, 'ns');

        return across === null || down === null ? '' : down + across || 'move';
    }
    /** The frame as it was put under the finger, gone with it that far (in shares of the picture). */
    function pull(was, grip, dx, dy) {
        const axis = (from, size, by, [first, last], least) => {
            const to = from + size;
            if (grip === 'move') return [within(from + by, 0, 1 - size), size];
            if (grip.includes(first)) { const at = within(from + by, 0, to - least); return [at, to - at]; }
            if (grip.includes(last)) return [from, within(to + by, from + least, 1) - from];

            return [from, size];
        };
        const [x, width] = axis(was.x, was.width, dx, 'we', Math.min(was.width, NARROWEST / (canvas.width * scale)));
        const [y, height] = axis(was.y, was.height, dy, 'ns', Math.min(was.height, NARROWEST / (canvas.height * scale)));
        framed = { x, y, width, height };
        place();
    }

    // What is being drawn: the finger and its spots. The picture itself is touched when the finger is lifted.
    let drawn = null;
    let justDrawn = false; // a mouse adds a click to what it has drawn, and that one is not a press
    function preview() {
        const spots = drawn?.spots ?? [];
        const [w, h] = [canvas.width * scale, canvas.height * scale];
        const line = tools.chosen === 'marker' ? spots.map(([x, y]) => `${x * w} ${y * h}`) : [];
        trace.firstChild.setAttribute('d', line.length ? `M${line.join('L')}L${line.at(-1)}` : '');
        trace.setAttribute('stroke-width', MARKER.width);
    }
    const drop = () => {
        if (drawn?.was) framed = drawn.was;
        drawn = null;
        preview();
        place();
    };

    stage.addEventListener('pointerdown', (e) => {
        justDrawn = false;
        if (drawn) return drop(); // a second finger: the picture is being moved
        const [x, y] = onStage(e.clientX, e.clientY);
        if (!['marker', 'crop'].includes(tools.chosen) || e.button || !e.isPrimary || x > stage.clientWidth || y > stage.clientHeight) return;
        const grip = framed && gripAt(e.clientX, e.clientY);
        if (grip === '') return;
        stage.setPointerCapture?.(e.pointerId);
        if (grip) stage.dataset.grip = grip;
        drawn = { finger: e.pointerId, spots: [spot(e.clientX, e.clientY)], ...(grip && { grip, was: framed, from: [e.clientX, e.clientY] }) };
        how.textContent = '';
        preview();
    });
    stage.addEventListener('pointermove', (e) => {
        if (!drawn && framed && e.pointerType !== 'touch') stage.dataset.grip = gripAt(e.clientX, e.clientY);
        if (e.pointerId !== drawn?.finger) return;
        if (drawn.grip) {
            const { was, grip, from } = drawn;

            return pull(was, grip, (e.clientX - from[0]) / (canvas.width * scale), (e.clientY - from[1]) / (canvas.height * scale));
        }
        drawn.spots.push(spot(e.clientX, e.clientY));
        preview();
    });
    stage.addEventListener('pointerup', (e) => {
        if (e.pointerId !== drawn?.finger) return;
        const { spots, grip } = drawn;
        drawn = null; // and not drop(): the frame stays where it was pulled
        preview();
        justDrawn = true;
        if (grip) return;
        picture.add({ line: spots.map(pointOf), width: MARKER.width / scale });
        undo.disabled = false;
    });
    stage.addEventListener('pointercancel', drop);
    stage.addEventListener('click', (e) => {
        if (justDrawn) return;
        const onIt = paper.contains(e.target);
        if (tools.chosen === null) {
            if (!onIt) view.close();
            else if (scale > whole() * 1.01) show(0);
            else show(1, spot(e.clientX, e.clientY));
        } else if (tools.chosen === 'number' && onIt) {
            const n = next();
            picture.add({ number: n, at: pointOf(spot(e.clientX, e.clientY)), radius: NUMBER.radius / whole() });
            view.close();
            numbered(n); // at once and not at `close`: a phone shows its keyboard only in answer to a press
        }
    });

    let pinch = null;
    const between = ([a, b]) => ({ gap: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });
    stage.addEventListener('touchstart', (e) => {
        pinch = null;
        if (e.touches.length !== 2) return;
        const { gap, x, y } = between([...e.touches]);
        pinch = { gap, scale, on: spot(x, y) };
    }, { passive: true });
    stage.addEventListener('touchmove', (e) => {
        // Not only the pinch: Chrome took the end of a line for a fling and swallowed the press on a button after it.
        if (e.cancelable && (pinch || tools.chosen)) e.preventDefault();
        if (!pinch || e.touches.length !== 2) return;
        const { gap, x, y } = between([...e.touches]);
        show(pinch.scale * (gap / pinch.gap), pinch.on, onStage(x, y));
    }, { passive: false });
    stage.addEventListener('touchend', () => { pinch = null; });

    function takeBack() {
        const last = picture.undo();
        if (last?.number) forgotten(last.number);
        if (last?.crop) show(0);
        choose(tools.chosen);
    }
    view.addEventListener('keydown', (e) => {
        if (e.code !== 'KeyZ' || !(e.ctrlKey || e.metaKey)) return;
        e.preventDefault();
        takeBack();
    });
    const turned = () => show(scale);
    addEventListener('resize', turned);
    view.addEventListener('close', () => {
        removeEventListener('resize', turned);
        if (tools.chosen !== 'number') tools.chosen = null;
        Object.assign(canvas.style, { width: '', height: '' });
        from.append(canvas);
        view.remove();
        if (root.activeElement === null || root.activeElement === from) from.focus();
    });
    root.append(view);
    view.showModal();
    choose(tools.chosen);
    preview();
    show(0);
}

/**
 * The same tools for a program of ours with a window of its own (v0.65.0): it keeps what pictureOf() gave it, shows that here as many
 * times as it is asked to, and takes the result from `picture.data()`. What was done may be taken back while it keeps the picture.
 *
 * @param {{words: object, tools?: {chosen: string|null}, next?: () => number, numbered?: (n: number) => void, forgotten?: (n: number) => void}} given
 *   `words` - marker, crop, number, undo, done, marker_how, crop_how, number_how, added; the rest as in look()
 * @returns {Promise<boolean>} once it is closed: whether anything was done to it since it was opened
 */
export function openPicture(picture, { words, tools = { chosen: null }, next = () => 1, numbered = () => {}, forgotten = () => {} }) {
    const { host, root } = ownRoot();
    element('div', '', picture.canvas); // the canvas goes back to where it was taken from
    const before = [...picture.marks];
    document.body.append(host);

    return new Promise((closed) => {
        // `close` does not go up: it is caught on its way down.
        root.addEventListener('close', () => {
            host.remove();
            closed(before.length !== picture.marks.length || before.some((mark, n) => mark !== picture.marks[n]));
        }, true);
        look(picture, { words, root, tools, next, numbered, forgotten });
    });
}

/** A remark about the page: words, screenshots or both. */
function remark(given, about) {
    const { words, way } = given;
    const message = field(words.message);
    const chooser = element('input');
    Object.assign(chooser, { type: 'file', accept: 'image/png,image/jpeg,image/webp', multiple: true });
    chooser.setAttribute('aria-label', way.way === 'touch' ? words.add_touch : words.add);
    // On a phone the row has no room for the words: the picture alone, named to a screen reader by the field.
    const add = element('label', 'add', '+', drawing('M4 5h16v14H4z', 'm4 16 5-5 4 4 2-2 5 5', 'M15.5 9h.01'), element('span', '', words.added), chooser);
    // On a phone the room is for the words; the pencil on the picture says the same.
    const tip = element('p', 'tip');
    tip.hidden = way.way === 'touch';
    const told = () => { tip.textContent = pictures.size ? words.edit : words.add; };
    const shown = element('div', 'pictures');
    const pictures = new Map(); // what is shown => the picture
    const tools = { chosen: null };
    let reading = Promise.resolve();

    // One count for all the pictures of a remark, and for what is numbered by hand: "2." in the words must be one place.
    const next = () => 1 + Math.max(0, ...[...pictures.values()].flatMap(({ marks }) => marks.map((mark) => mark.number ?? 0)), ...[...message.value.matchAll(/^[ \t]*(\d{1,2})\. /gm)].map(([, n]) => Number(n)));
    const numbered = (n) => {
        const before = message.value.trimEnd();
        message.value = `${before}${before && '\n'}${n}. `;
        message.focus();
        message.setSelectionRange(message.value.length, message.value.length);
        message.scrollTop = message.scrollHeight;
    };
    /** Its line goes with it, unless something is written there. */
    const forgotten = (n) => { message.value = message.value.replace(new RegExp(`(^|\\n)${n}\\. *(?=\\n|$)`), ''); };

    const { dialog, say } = openWindow({
        ...given, title: words.remark, thanks: words.sent, content: [message, shown, tip], tools: [add],
        collect: () => (pictures.size || message.value.trim() ? { ...way, ...about, message: message.value.trim(), pictures: [...pictures.values()].map((picture) => picture.data()) } : words.empty),
    });

    told();

    async function take(file) {
        if (pictures.size >= MOST_PICTURES) return say(words.most);
        let picture;
        try {
            picture = await pictureOf(file);
        } catch {
            return say(words.unreadable);
        }
        const open = element('button', 'open', picture.canvas);
        open.type = 'button';
        open.setAttribute('aria-label', words.edit);
        open.addEventListener('click', () => { if (open.contains(picture.canvas)) look(picture, { words, root: open.getRootNode(), tools, next, numbered, forgotten }); });
        const away = element('button', 'away', '×');
        away.type = 'button';
        away.setAttribute('aria-label', words.remove);
        const card = element('div', 'picture', open, away);
        away.addEventListener('click', () => { pictures.delete(card); card.remove(); told(); message.focus(); });
        pictures.set(card, picture);
        shown.append(card);
        told();
        say('');
    }
    const takeAll = (files) => { for (const file of files) reading = reading.then(() => take(file)); };

    chooser.addEventListener('change', () => { takeAll([...chooser.files]); chooser.value = ''; });
    const over = (e) => { e.preventDefault(); message.classList.add('over'); };
    const left = () => message.classList.remove('over');
    // On the whole window: dropped beside ours, the browser would open the file instead of the page.
    const listeners = {
        paste: (e) => {
            const files = [...(e.clipboardData?.files ?? [])];
            if (!files.length) return; // words go into the field by themselves
            e.preventDefault();
            takeAll(files);
        },
        dragover: over, dragleave: left,
        drop: (e) => { e.preventDefault(); left(); takeAll([...(e.dataTransfer?.files ?? [])]); },
    };
    for (const [name, listener] of Object.entries(listeners)) window.addEventListener(name, listener, true);
    dialog.addEventListener('close', () => { for (const [name, listener] of Object.entries(listeners)) window.removeEventListener(name, listener, true); });
    message.focus();
}

/** The combination as CorrectionRules::COMBINATION reads it. By the key and not by its letter: the layout may be any. */
export function combinationOf(e) {
    const key = e.code === 'NumpadEnter' ? 'Enter' : e.code;
    if (!(e.ctrlKey || e.metaKey) || !/^(Enter|Key[A-Z]|Digit\d)$/.test(key)) return null;

    return ['ctrl', e.altKey && 'alt', e.shiftKey && 'shift', key].filter(Boolean).join('+');
}

/** Three fingers put down and held still. Told while they still lie there. */
function onThreeFingers(held) {
    let timer = 0;
    let fingers = null; // where each was put down
    const drop = () => { clearTimeout(timer); fingers = null; };
    const listen = (name, listener) => document.addEventListener(name, listener, { passive: true });

    listen('touchstart', (e) => {
        drop();
        if (e.touches.length !== 3) return;
        fingers = new Map([...e.touches].map((t) => [t.identifier, [t.clientX, t.clientY]]));
        timer = setTimeout(() => {
            const at = [...fingers.values()];
            fingers = null;
            held(at.reduce((sum, [x]) => sum + x, 0) / 3, at.reduce((sum, [, y]) => sum + y, 0) / 3);
        }, HOLD);
    });
    listen('touchmove', (e) => {
        for (const t of fingers ? e.touches : []) {
            const from = fingers?.get(t.identifier);
            if (from && Math.hypot(t.clientX - from[0], t.clientY - from[1]) > DRIFT) drop();
        }
    });
    listen('touchend', drop);
    listen('touchcancel', drop);
}

/** @param {{at: string, program?: boolean}} page  where to send, and whether it is the program and not an open page */
export function setUpCorrections({ at, program = false }) {
    let busy = false;

    /** Whether this may be sent so, and the window for it. */
    async function open(way, text) {
        if (busy || document.querySelector('[data-corrections-window]')) return;
        busy = true;
        try {
            const about = text ?? { place: headingInSight(program) };
            const answer = await post(`${at}/ask`, { ...way, lang: document.documentElement.lang.slice(0, 10) });
            const { words, ...may } = answer.ok ? await answer.json() : {};
            const kind = text ? may.text : may.pictures;
            if (!words || !kind) return;
            (text ? wording : remark)({ at, program, words, way, known: kind === 'known' }, about);
        } catch { // no connection: nothing opens, as when it is not allowed
        } finally {
            busy = false;
        }
    }

    document.addEventListener('keydown', (e) => {
        const combination = combinationOf(e);
        if (!combination || e.repeat || e.isComposing || e.target.closest?.(`${FIELDS}, dialog`)) return;
        const usual = combination === 'ctrl+Enter';
        if (!usual && !e.shiftKey && !e.altKey) return; // Ctrl+C and the like
        if (combination.endsWith('Enter')) e.preventDefault();
        if (getSelection().toString().trim().length > LONGEST) return;
        open(usual ? { way: 'keys' } : { way: 'code', combination }, selected(program));
    });
    onThreeFingers((x, y) => open({ way: 'touch' }, selected(program) ?? touched(x, y, program)));

    const phone = matchMedia('(pointer: coarse)').matches;
    for (const hint of document.querySelectorAll('[data-corrections-hint]')) {
        hint.querySelector('[data-corrections-keys]').hidden = phone;
        hint.querySelector('[data-corrections-touch]').hidden = !phone;
        hint.hidden = false;
    }
}

const loaded = document.querySelector('script[data-larafoundry-corrections]');
if (loaded) setUpCorrections({ at: loaded.dataset.at, program: loaded.dataset.larafoundryCorrections === 'program' });
