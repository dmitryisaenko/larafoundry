/**
 * Corrections from the pages (v0.61.0): another wording for a selected text or, with nothing selected, screenshots with
 * a few words. On a computer Ctrl+Enter (Cmd+Enter on a Mac), on a phone three fingers held on the text or beside it.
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
dialog { --ground: #fff; --ink: #17203a; --soft: #56607a; --line: #c9d1e2; --field: #fff; --quiet: #f2f4f9; --main: #2f55c8; --on-main: #fff;
    box-sizing: border-box; width: min(36rem, calc(100vw - 1.5rem)); max-height: calc(100dvh - 1.5rem); margin: auto; padding: 0; overflow-y: auto; border: 1px solid var(--line); border-radius: 16px;
    background: var(--ground); color: var(--ink); box-shadow: 0 20px 60px rgb(0 0 0 / .3); font: 16px/1.5 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; text-align: start; }
dialog.dark { --ground: #1b2233; --ink: #eef1f8; --soft: #a9b3c9; --line: #3a4560; --field: #141a28; --quiet: #242d42; --main: #8fb0ff; --on-main: #0d1a3d; color-scheme: dark; }
dialog::backdrop { background: rgb(0 0 0 / .5); }
* { box-sizing: border-box; }
form { display: grid; gap: 16px; padding: 18px 20px 20px; }
header, .end { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
h2, p, fieldset { margin: 0; padding: 0; border: 0; }
h2 { font-size: 18px; line-height: 1.3; font-weight: 600; }
button { min-height: 44px; border: 0; border-radius: 10px; font: inherit; color: inherit; cursor: pointer; }
.close { flex: none; width: 44px; margin: -6px -10px -6px 0; background: none; font-size: 26px; line-height: 1; color: var(--soft); }
.send { flex: none; padding: 0 20px; background: var(--main); color: var(--on-main); font-weight: 600; }
.send:disabled { opacity: .5; cursor: default; }
:is(button, textarea):focus-visible, :is(.add, .tags label):focus-within { outline: 2px solid var(--main); outline-offset: 2px; }
.name, legend, .outcome, .add { padding: 0; font-size: 15px; color: var(--soft); }
.was { max-height: 25dvh; margin-top: 4px; padding: 8px 12px; overflow-y: auto; border-radius: 10px; background: var(--quiet); white-space: pre-line; overflow-wrap: anywhere; }
textarea { display: block; width: 100%; min-height: 7rem; max-height: 40dvh; margin-top: 4px; padding: 8px 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--field); color: var(--ink); font: inherit; font-size: 16px; resize: vertical; }
.add { display: flex; align-items: center; justify-content: center; min-height: 76px; padding: 12px 16px; border: 2px dashed var(--line); border-radius: 10px; text-align: center; cursor: pointer; }
.add.over { border-color: var(--main); }
input { position: absolute; width: 1px; height: 1px; opacity: 0; }
.pictures { display: flex; flex-wrap: wrap; gap: 14px; }
.pictures:empty { display: none; }
.picture { position: relative; }
canvas { display: block; max-width: 11rem; max-height: 6.5rem; border: 1px solid var(--line); border-radius: 8px; }
.away { position: absolute; top: -12px; right: -12px; width: 32px; min-height: 32px; border: 1px solid var(--line); border-radius: 50%; background: var(--ground); font-size: 18px; line-height: 1; }
.tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; font-size: 15px; }
.tags label { display: flex; align-items: center; min-height: 44px; padding: 0 11px; border: 1px solid var(--line); border-radius: 10px; color: var(--ink); cursor: pointer; }
.tags label:has(:checked) { border-color: var(--main); background: var(--main); color: var(--on-main); font-weight: 600; }
.outcome { flex: 1; min-width: 0; }
`;

function element(name, className, ...children) {
    const el = document.createElement(name);
    if (className) el.className = className;
    el.append(...children);

    return el;
}

/** How soon it is to be done: only for one of us. The choice is `normal` until another is made. */
function tags(words) {
    const choices = ['normal', 'important', 'urgent'].map((tag) => {
        const radio = element('input');
        Object.assign(radio, { type: 'radio', name: 'tag', value: tag, checked: tag === 'normal' });

        return element('label', '', radio, words[tag]);
    });

    return element('fieldset', '', element('legend', '', words.tag), element('div', 'tags', ...choices));
}

/**
 * @param {{at: string, program: boolean, words: object, title: string, thanks: string, known: boolean, content: Node[], collect: () => object|string}} given
 *   `collect` gives what is to be sent, or why there is nothing to send
 */
function openWindow({ at, program, words, title, thanks, known, content, collect }) {
    const close = element('button', 'close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', words.close);
    const page = surroundings(program); // before the window: it may move the page
    const outcome = element('p', 'outcome');
    outcome.setAttribute('role', 'status');
    const send = element('button', 'send', words.send);
    const form = element('form', '', element('header', '', element('h2', '', title), close), ...content, ...(known ? [tags(words)] : []), element('div', 'end', outcome, send));
    const dialog = element('dialog', isDark() ? 'dark' : '', form);
    dialog.setAttribute('aria-label', title);

    const host = document.createElement('div');
    host.lang = document.documentElement.lang;
    host.dataset.correctionsWindow = '';
    const root = host.attachShadow({ mode: 'open' });
    const look = new CSSStyleSheet();
    look.replaceSync(LOOK);
    root.adoptedStyleSheets = [look];
    root.append(dialog);
    // From outside every key pressed in the window comes from a plain element: the shortcuts of the page would take the letters.
    for (const name of ['keydown', 'keyup', 'keypress']) host.addEventListener(name, (e) => e.stopPropagation());

    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => host.remove());
    dialog.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return;
        e.preventDefault();
        form.requestSubmit(send);
    });
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (send.disabled) return;
        const body = collect();
        if (typeof body === 'string') {
            outcome.textContent = body;

            return;
        }
        send.disabled = true;
        outcome.textContent = '';
        const tag = new FormData(form).get('tag');
        try {
            const answer = await post(at, { ...body, ...page, ...(tag ? { tag } : {}) });
            if (!answer.ok) throw answer;
            outcome.textContent = thanks;
            setTimeout(() => dialog.close(), 1200);
        } catch (failed) { // what is typed stays
            outcome.textContent = failed.status === 429 ? words.many : words.failed;
            send.disabled = false;
        }
    });

    document.body.append(host);
    dialog.showModal();

    return { dialog, say: (text) => { outcome.textContent = text; } };
}

const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });

function field(name) {
    const area = element('textarea');
    area.maxLength = 5000;

    return [area, element('label', 'name', name, area)];
}

/** Another wording for the text. */
function wording(given, correction) {
    const { words, way } = given;
    const [area, label] = field(words.proposed);
    area.value = correction.was;
    openWindow({
        ...given, title: words.title, thanks: words.sent,
        content: [element('div', '', element('p', 'name', words.was), element('p', 'was', correction.was)), label],
        collect: () => (area.value.trim() === correction.was ? words.same : { ...way, ...correction, proposed: area.value.trim() }),
    });
    area.focus();
    // A word is typed anew, in a long text a letter is put right: there the first key must not wipe it all.
    if (correction.was.length <= 40) area.select();
    else area.setSelectionRange(area.value.length, area.value.length);
}

/** The picture as it is sent: small enough for the server, large enough to read the letters on it. Throws when it is none. */
async function pictureOf(file) {
    const image = await createImageBitmap(file);
    let scale = Math.min(1, Math.sqrt(POINTS / (image.width * image.height)));
    for (;;) {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(image.width * scale));
        canvas.height = Math.max(1, Math.floor(image.height * scale));
        const paint = canvas.getContext('2d');
        paint.fillStyle = '#fff'; // a transparent picture would turn black in JPEG
        paint.fillRect(0, 0, canvas.width, canvas.height);
        paint.drawImage(image, 0, 0, canvas.width, canvas.height);
        for (const [kind, quality] of [['webp', 0.92], ['jpeg', 0.85], ['jpeg', 0.7]]) { // Safari draws no webp and gives a PNG
            const data = canvas.toDataURL(`image/${kind}`, quality);
            if (data.length <= LONGEST_PICTURE) return { canvas, data };
        }
        scale *= 0.75;
    }
}

/** A remark about the page: words, screenshots or both. */
function remark(given, about) {
    const { words, way } = given;
    const [message, label] = field(words.message);
    const chooser = element('input');
    Object.assign(chooser, { type: 'file', accept: 'image/png,image/jpeg,image/webp', multiple: true });
    const target = element('label', 'add', way.way === 'touch' ? words.add_touch : words.add, chooser);
    const shown = element('div', 'pictures');
    const pictures = new Map(); // what is shown => what is sent
    let reading = Promise.resolve();

    const { dialog, say } = openWindow({
        ...given, title: words.remark, thanks: words.sent, content: [target, shown, label],
        collect: () => (pictures.size || message.value.trim() ? { ...way, ...about, message: message.value.trim(), pictures: [...pictures.values()] } : words.empty),
    });

    async function add(file) {
        if (pictures.size >= MOST_PICTURES) return say(words.most);
        let picture;
        try {
            picture = await pictureOf(file);
        } catch {
            return say(words.unreadable);
        }
        picture.canvas.setAttribute('role', 'img');
        picture.canvas.setAttribute('aria-label', words.added);
        const away = element('button', 'away', '×');
        away.type = 'button';
        away.setAttribute('aria-label', words.remove);
        const card = element('div', 'picture', picture.canvas, away);
        away.addEventListener('click', () => { pictures.delete(card); card.remove(); message.focus(); });
        pictures.set(card, picture.data);
        shown.append(card);
        say('');
    }
    const take = (files) => { for (const file of files) reading = reading.then(() => add(file)); };

    chooser.addEventListener('change', () => { take([...chooser.files]); chooser.value = ''; });
    const over = (e) => { e.preventDefault(); target.classList.add('over'); };
    const left = () => target.classList.remove('over');
    // On the whole window: dropped beside ours, the browser would open the file instead of the page.
    const listeners = {
        paste: (e) => {
            const files = [...(e.clipboardData?.files ?? [])];
            if (!files.length) return; // words go into the field by themselves
            e.preventDefault();
            take(files);
        },
        dragover: over, dragleave: left,
        drop: (e) => { e.preventDefault(); left(); take([...(e.dataTransfer?.files ?? [])]); },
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
