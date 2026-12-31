import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { combinationOf, selected, setUpCorrections, touched } from '../resources/js/corrections.js';

const words = { title: 'Suggest', was: 'Now', proposed: 'Replace with', send: 'Send', close: 'Close', sent: 'Thanks', same: 'Same', failed: 'Failed', many: 'Many', remark: 'What is wrong', message: 'Describe', add: 'Add', add_touch: 'Choose', empty: 'Empty', most: 'Most', unreadable: 'Bad', tag: 'How soon', normal: 'Normal', important: 'Important', urgent: 'Urgent' };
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
    await vi.waitFor(() => expect(dialog.querySelector('.outcome').textContent).toBe('Thanks'));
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
