import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { combinationOf, openPicture, pictureOf, selected, setUpCorrections, touched } from '../resources/js/corrections.js';

const words = { title: 'Suggest', was: 'Now', proposed: 'Replace with', send: 'Send', close: 'Close', sent: 'Thanks', same: 'Same', failed: 'Failed', many: 'Many', offline: 'Offline', again: 'Send again', remark: 'What is wrong', message: 'Describe', add: 'Add', add_touch: 'Choose', empty: 'Empty', most: 'Most', unreadable: 'Bad', added: 'Screenshot', edit: 'Edit', marker: 'Marker', marker_how: 'Draw', crop: 'Crop', crop_how: 'Frame', number: 'Number', number_how: 'Press', undo: 'Undo', done: 'Done', tag: 'How soon', normal: 'Normal', important: 'Important', urgent: 'Urgent' };
const answer = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const settle = () => vi.waitFor(() => expect(fetch).toHaveBeenCalled()).then(() => new Promise((done) => { setTimeout(done, 5); }));
const opened = () => document.querySelector('[data-corrections-window]')?.shadowRoot.querySelector('dialog') ?? null;
const press = (more = {}, target = document.body) => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', ctrlKey: true, bubbles: true, cancelable: true, ...more }));
const sent = (n) => JSON.parse(fetch.mock.calls[n][1].body);

function select(node, from, to) {
    const range = document.createRange();
    range.setStart(node, from);
    range.setEnd(node, to);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
}

// The listeners stay on the document of the file, so they are set once, on an open page.
globalThis.matchMedia ??= () => ({ matches: false });
HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
HTMLDialogElement.prototype.close ??= function () { this.open = false; this.dispatchEvent(new Event('close')); };
Element.prototype.scrollIntoView ??= () => {};
if (!CSSStyleSheet.prototype.replaceSync) CSSStyleSheet.prototype.replaceSync = () => {};
setUpCorrections({ at: '/corrections' });

beforeEach(() => {
    document.documentElement.lang = 'en';
    document.body.innerHTML = '<h2>Orders</h2><p>Press the button on the right</p><textarea></textarea>';
    globalThis.fetch = vi.fn(async (url) => (url.endsWith('/ask') ? answer({ text: 'anybody', pictures: null, words }) : answer({}, 201)));
});
afterEach(() => {
    opened()?.close();
    getSelection().removeAllRanges();
    delete globalThis.laraFoundryPhrases;
    delete globalThis.laraFoundryPage;
    history.replaceState(null, '', '/');
});

describe('where a text stands', () => {
    it('is told on an open page by what is around it', () => {
        select(document.querySelector('p').firstChild, 6, 16);

        expect(selected(false)).toMatchObject({ was: 'the button', text_before: 'Press ', text_after: ' on the right', place: 'Orders' });
        select(document.querySelector('p').firstChild, 6, 17); // a double click takes the space after the word
        expect(selected(false)).toMatchObject({ was: 'the button', text_after: ' on the right' });
    });

    it('is told in the program by its phrase, and nothing of the people there is taken', () => {
        globalThis.laraFoundryPhrases = () => ({ 'Order total': 'Order total', Total: 'Total' });
        document.body.innerHTML = '<h2>Olena Bondar</h2><table><tr><td>Total 1 404 of Olena Bondar</td></tr></table>';
        select(document.querySelector('td').firstChild, 0, 5);

        const correction = selected(true);
        expect(correction).toMatchObject({ was: 'Total', text_before: '', text_after: '' });
        expect(JSON.stringify(correction)).not.toContain('Olena');
    });

    it('under the fingers is a whole text, in the program only a phrase of ours', () => {
        const [button, name, area] = [document.createElement('button'), document.createElement('td'), document.querySelector('textarea')];
        button.textContent = 'Save';
        name.textContent = 'Olena Bondar';
        document.body.append(button, name);
        globalThis.laraFoundryPhrases = () => ({ Save: 'Save' });
        const under = (el, program) => { document.elementFromPoint = () => el; return touched(1, 1, program)?.was ?? null; };

        expect([under(button, true), under(name, true), under(name, false), under(area, false), under(document.body, false)]).toEqual(['Save', null, 'Olena Bondar', null, null]);
    });
});

it('reads a combination by the key, whatever the layout', () => {
    expect(combinationOf({ ctrlKey: true, shiftKey: true, code: 'KeyK', key: 'Л' })).toBe('ctrl+shift+KeyK');
    expect(combinationOf({ metaKey: true, altKey: true, shiftKey: true, code: 'NumpadEnter' })).toBe('ctrl+alt+shift+Enter');
    expect(combinationOf({ shiftKey: true, code: 'Enter' })).toBeNull();
    expect(combinationOf({ ctrlKey: true, code: 'F5' })).toBeNull();
});

it('asks first, opens the window and sends what was asked for', async () => {
    history.replaceState(null, '', '/orders/7?tab=papers#notes');
    globalThis.laraFoundryPage = () => 'Orders/Show';
    select(document.querySelector('p').firstChild, 6, 16);
    press();
    await settle();

    expect(sent(0)).toEqual({ way: 'keys', lang: 'en' });
    const dialog = opened();
    expect(dialog.querySelector('fieldset')).toBeNull(); // how soon is asked only of one of us
    dialog.querySelector('textarea').value = 'the green button';
    dialog.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));

    expect(fetch.mock.calls[1][0]).toBe('/corrections');
    expect(sent(1)).toMatchObject({ way: 'keys', was: 'the button', proposed: 'the green button', text_before: 'Press ', lang: 'en', path: '/orders/7', query: '?tab=papers#notes', component: 'Orders/Show', program: false });
    await vi.waitFor(() => expect(dialog.querySelector('.sent p').textContent).toBe('Thanks'));
});

it('tells by the whole window that it was sent, and why not, and sends the same again as the same', async () => {
    select(document.querySelector('p').firstChild, 6, 16);
    press();
    await settle();
    const dialog = opened();
    const [area, failed] = [dialog.querySelector('textarea'), dialog.querySelector('.failed')];
    area.value = 'the red button';
    const outcomes = [new TypeError('Failed to fetch'), answer({}, 500), answer({}, 429), answer({}, 201)];
    fetch.mockImplementation(async () => { const now = outcomes.shift(); if (now instanceof Error) throw now; return now; });
    const go = async (button) => { button.click(); await new Promise((done) => { setTimeout(done, 5); }); };
    expect(failed.hidden).toBe(true);

    await go(dialog.querySelector('.send'));
    expect([failed.hidden, failed.querySelector('p').textContent, area.value, dialog.querySelector('.send').disabled]).toEqual([false, 'Offline', 'the red button', false]);
    await go(failed.querySelector('.again'));
    expect(failed.querySelector('p').textContent).toBe('Failed');
    area.value = 'the green button'; // another correction by now
    await go(failed.querySelector('.again'));
    expect(failed.querySelector('p').textContent).toBe('Many');
    await go(failed.querySelector('.again'));

    const refs = [1, 2, 3, 4].map((n) => sent(n).ref);
    expect(refs[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect([refs[0] === refs[1], refs[1] === refs[2], refs[2] === refs[3]]).toEqual([true, false, true]);
    expect(dialog.querySelector('form')).toBeNull();
    expect(dialog.querySelector('.sent p').textContent).toBe('Thanks');
    expect(opened()).not.toBeNull();
    dialog.querySelector('.sent').click();
    expect(opened()).toBeNull();
});

it('shows nothing where it is not allowed', async () => {
    press(); // nothing is selected, and pictures are not for everybody
    await settle();
    expect(opened()).toBeNull();

    fetch.mockImplementation(async () => answer({}, 429));
    select(document.querySelector('p').firstChild, 6, 16);
    press();
    await settle();
    expect(opened()).toBeNull();
});

it('asks about any other combination without saying which is the one, and lets one of us say how soon', async () => {
    fetch.mockImplementation(async (url) => (url.endsWith('/ask') ? answer({ text: 'known', pictures: 'known', words }) : answer({}, 201)));
    press({ shiftKey: true });
    await settle();

    expect(sent(0)).toEqual({ way: 'code', combination: 'ctrl+shift+Enter', lang: 'en' });
    const dialog = opened();
    dialog.querySelector('[value=urgent]').checked = true;
    const submit = () => dialog.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    submit();
    expect(dialog.querySelector('.outcome').textContent).toBe('Empty');
    dialog.querySelector('textarea').value = 'It is cut';
    submit();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(sent(1)).toMatchObject({ way: 'code', combination: 'ctrl+shift+Enter', message: 'It is cut', tag: 'urgent', pictures: [] });
});

it('keeps how soon behind one button that says what is chosen', async () => {
    fetch.mockImplementation(async () => answer({ text: 'known', pictures: 'known', words }));
    press();
    await settle();
    const [button, list] = [opened().querySelector('.soon'), opened().querySelector('fieldset')];
    const urgent = list.querySelector('[value=urgent]');

    expect([list.hidden, button.textContent]).toEqual([true, 'How soon normal']);
    button.click();
    expect([list.hidden, button.getAttribute('aria-expanded')]).toEqual([false, 'true']);
    urgent.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect([list.hidden, button.textContent, new FormData(opened().querySelector('form')).get('tag')]).toEqual([true, 'How soon urgent', 'urgent']);
});

it('leaves the fields of the page and the usual combinations alone', () => {
    press({}, document.querySelector('textarea'));
    press({ key: 'c', code: 'KeyC' });
    press({ ctrlKey: false });

    expect(fetch).not.toHaveBeenCalled();
});

describe('three fingers', () => {
    const touch = (name, points) => {
        const e = new Event(name, { bubbles: true });
        e.touches = points.map(([clientX, clientY], identifier) => ({ identifier, clientX, clientY }));
        document.dispatchEvent(e);
    };
    const three = [[10, 10], [50, 10], [90, 10]];
    beforeEach(() => { vi.useFakeTimers(); document.elementFromPoint = () => document.querySelector('p'); });
    afterEach(() => vi.useRealTimers());

    it('held still ask', () => {
        touch('touchstart', three.slice(0, 2));
        touch('touchstart', three);
        touch('touchmove', [[14, 12], [50, 10], [90, 10]]);
        vi.advanceTimersByTime(700);

        expect(sent(0)).toMatchObject({ way: 'touch' });
    });

    it('moved, taken away, or only two do not', () => {
        touch('touchstart', three);
        touch('touchmove', [[10, 60], [50, 60], [90, 60]]);
        vi.advanceTimersByTime(700);
        touch('touchstart', three);
        touch('touchend', three.slice(0, 2));
        vi.advanceTimersByTime(700);
        touch('touchstart', three.slice(0, 2));
        vi.advanceTimersByTime(700);

        expect(fetch).not.toHaveBeenCalled();
    });
});

describe('a screenshot', () => {
    const inWindow = (css) => document.querySelector('[data-corrections-window]').shadowRoot.querySelector(css);
    const area = () => inWindow('textarea');
    const canvas = () => inWindow('canvas');
    const at = (type, x, y, more = {}) => inWindow('.stage canvas').dispatchEvent(Object.assign(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }), { pointerId: 1, isPrimary: true, ...more }));
    const drag = (...spots) => {
        at('pointerdown', ...spots[0]);
        spots.slice(1).forEach((spot) => at('pointermove', ...spot));
        at('pointerup', ...spots.at(-1));
        inWindow('.stage').dispatchEvent(new MouseEvent('click', { bubbles: true })); // a mouse adds it, and to the stage that held it
    };
    const frame = () => ['left', 'top', 'width', 'height'].map((side) => `${Math.round(parseFloat(inWindow('.frame').style[side]))}px`);
    const number = (x, y) => {
        inWindow('.open').click();
        if (inWindow('.number').getAttribute('aria-pressed') !== 'true') inWindow('.number').click();
        at('click', x, y);
    };
    let written;

    // jsdom has no canvas and no layout: a paper of 200 by 100 on a stage as large, and a note of whatever is drawn.
    beforeEach(async () => {
        written = [];
        const paint = new Proxy({}, { get: (_, name) => (...given) => { if (['drawImage', 'fillText', 'stroke'].includes(name)) written.push([name, given[0]]); }, set: () => true });
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => paint);
        vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(function () { return `data:image/webp;base64,${this.width}x${this.height}`; });
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 200, height: 100 });
        vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(200);
        vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(100);
        globalThis.createImageBitmap = async () => ({ width: 400, height: 200 });
        fetch.mockImplementation(async (url) => (url.endsWith('/ask') ? answer({ text: 'known', pictures: 'known', words }) : answer({}, 201)));
        press();
        await settle();
        await paste();
    });
    afterEach(() => {
        inWindow('.view')?.close();
        vi.restoreAllMocks();
    });

    const paste = async () => {
        const before = inWindow('.pictures').children.length;
        window.dispatchEvent(Object.assign(new Event('paste', { cancelable: true }), { clipboardData: { files: [{}] } }));
        await vi.waitFor(() => expect(inWindow('.pictures').children.length).toBe(before + 1));
    };

    it('takes a number, closes at once and waits in the text beside the same number', () => {
        area().value = 'It is crooked';
        number(50, 50);

        expect(inWindow('.view')).toBeNull();
        expect(written.filter(([name]) => name === 'fillText')).toEqual([['fillText', '1']]);
        expect(area().value).toBe('It is crooked\n1. ');
        expect(document.querySelector('[data-corrections-window]').shadowRoot.activeElement).toBe(area());
        expect(area().selectionStart).toBe(area().value.length);
    });

    it('counts on over all the screenshots and what is numbered by hand', async () => {
        number(50, 50);
        area().value += 'the button\n3. and this';
        await paste();
        number(150, 50);
        expect(area().value).toBe('1. the button\n3. and this\n4. ');

        area().value += 'the line';
        inWindow('.open').click();
        expect(inWindow('.number .next').textContent).toBe('5');
        expect(inWindow('.number').getAttribute('aria-pressed')).toBe('true'); // it stays chosen for the next one
    });

    it('takes the last thing back, and the line of a number with it while nothing is written there', () => {
        number(50, 50);
        inWindow('.open').click();
        inWindow('.undo').click();
        expect(area().value).toBe('');
        expect(inWindow('.undo').disabled).toBe(true);

        at('click', 60, 60);
        area().value += 'the button';
        inWindow('.open').click();
        inWindow('.undo').click();
        expect(area().value).toBe('1. the button');
        expect(inWindow('.number .next').textContent).toBe('2');
    });

    it('is cropped to the frame, marked, and goes as it is then seen', async () => {
        inWindow('.open').click();
        inWindow('.crop').click();
        expect(frame()).toEqual(['20px', '10px', '160px', '80px']); // there at once, a tenth from every side
        drag([20, 10], [50, 25]); // its corner
        drag([180, 60], [150, 60]); // its right edge
        drag([100, 88], [100, 73]); // and the lower one
        expect(frame()).toEqual(['50px', '25px', '100px', '50px']);
        expect([inWindow('.stage canvas').width, inWindow('.undo').disabled]).toEqual([400, true]); // not cut yet
        inWindow('.done').click();
        expect([inWindow('.stage canvas').width, inWindow('.stage canvas').height]).toEqual([200, 100]);
        expect(inWindow('.crop').getAttribute('aria-pressed')).toBe('false');

        inWindow('.marker').click();
        written = [];
        drag([10, 10], [60, 10], [90, 12]);
        expect(written.map(([name]) => name)).toEqual(['drawImage', 'stroke']);
        inWindow('.done').click();
        await vi.waitFor(() => expect(inWindow('.view')).toBeNull());
        expect(canvas().style.width).toBe('');

        inWindow('.send').click();
        await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
        expect(sent(1).pictures).toEqual(['data:image/webp;base64,200x100']);
    });

    it('has a frame that moves as a whole, stays within the picture and is never pulled inside out', () => {
        inWindow('.open').click();
        inWindow('.crop').click();
        drag([100, 50], [110, 55], [400, -300]);
        expect(frame()).toEqual(['40px', '0px', '160px', '80px']);
        drag([100, 78], [100, -500]);
        expect(frame()).toEqual(['40px', '0px', '160px', '40px']);
        at('pointerdown', 100, 20);
        at('pointermove', 60, 20);
        at('pointerdown', 90, 90, { pointerId: 2, isPrimary: false }); // two fingers move the picture and not the frame
        expect(frame()).toEqual(['40px', '0px', '160px', '40px']);
    });

    it('is not cut without Done: any other button takes the frame away', () => {
        inWindow('.open').click();
        for (const name of ['crop', 'marker', 'number']) {
            inWindow('.crop').click();
            drag([180, 50], [120, 50]);
            inWindow(`.${name}`).click();
            expect([inWindow('.stage canvas').width, inWindow('.frame').hidden]).toEqual([400, true]);
        }
        inWindow('.crop').click();
        expect(frame()).toEqual(['20px', '10px', '160px', '80px']);
        inWindow('.done').click();
        expect([inWindow('.stage canvas').width, inWindow('.undo').disabled, inWindow('.view') === null]).toEqual([320, false, false]);
    });

    it('is not drawn on by the finger that comes to move it', () => {
        inWindow('.open').click();
        inWindow('.marker').click();
        at('pointerdown', 10, 10);
        at('pointermove', 40, 10);
        at('pointerdown', 90, 90, { pointerId: 2, isPrimary: false });
        at('pointermove', 60, 10);
        at('pointerup', 60, 10);

        expect(inWindow('.undo').disabled).toBe(true);
    });

    it('is opened by a program of ours without the window, keeps what was done and says whether anything was', async () => {
        const picture = await pictureOf({});
        const numbered = vi.fn();
        const own = (css) => [...document.body.children].map((el) => el.shadowRoot?.querySelector(`.view ${css}`)).find(Boolean);

        let closed = openPicture(picture, { words, next: () => 7, numbered });
        own('.done').click();
        expect(await closed).toBe(false);

        closed = openPicture(picture, { words, next: () => 7, numbered });
        own('.number').click();
        own('canvas').dispatchEvent(new MouseEvent('click', { clientX: 50, clientY: 50, bubbles: true }));
        expect(await closed).toBe(true);
        expect(numbered).toHaveBeenCalledWith(7);
        expect(own('canvas')).toBeUndefined(); // nothing of it is left on the page

        closed = openPicture(picture, { words });
        own('.undo').click();
        own('.done').click();
        expect(await closed).toBe(true);
        expect(picture.marks).toEqual([]);
    });
});
