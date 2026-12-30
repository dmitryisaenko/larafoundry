import { createI18n } from 'vue-i18n';
import { router } from '@inertiajs/vue3';

/**
 * Build a vue-i18n instance from Inertia shared props.
 *
 * The backend (`HandleInertiaRequests`) shares `locale` and `translations`;
 * this mirrors the legacy host's setup but is packaged for reuse. Messages are
 * registered under the active locale only — Inertia re-shares them on locale
 * change, so there is no need to ship every language to the client.
 *
 * @param {object} pageProps  `props.initialPage.props` from Inertia setup
 * @returns {import('vue-i18n').I18n}
 */
export function createAppI18n(pageProps = {}) {
    const locale = pageProps.locale || 'en';
    const messages = pageProps.translations || {};

    return createI18n({
        legacy: false,
        locale,
        fallbackLocale: 'en',
        messages: {
            [locale]: messages,
        },
        pluralRules: pluralRules(),
        // Translation keys are full English phrases; a missing key should fall
        // back to the key itself silently rather than warn on every render.
        missingWarn: false,
        fallbackWarn: false,
    });
}

/**
 * Pick the plural form for East Slavic languages: 1 кредит, 2 кредити, 5 кредитів
 * (and 21 / 22 / 25 the same way, 11-14 always the third form).
 *
 * vue-i18n's built-in rule only knows one/other, so a three-form message such as
 * `'{n} кредит | {n} кредити | {n} кредитів'` would pick the wrong form for every
 * number past 1. A message with only two forms (an untranslated English one)
 * keeps the one/other choice.
 *
 * @param {number} choice
 * @param {number} choicesLength
 * @returns {number}
 */
export function eastSlavicPlural(choice, choicesLength) {
    const n = Math.abs(choice);

    if (choicesLength < 3) {
        return n === 1 ? 0 : 1;
    }

    const mod10 = n % 10;
    const mod100 = n % 100;

    if (mod10 === 1 && mod100 !== 11) {
        return 0;
    }

    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
        return 1;
    }

    return 2;
}

/**
 * Pick the plural form for Polish: 1 kredyt, 2 kredyty, 5 kredytów, 21 kredytów.
 *
 * Unlike the East Slavic rule, only 1 itself takes the first form - 21, 31, 101
 * take the third. 2-4 take the second unless the number ends in 12-14. A message
 * with only two forms (an untranslated English one) keeps the one/other choice.
 *
 * @param {number} choice
 * @param {number} choicesLength
 * @returns {number}
 */
export function polishPlural(choice, choicesLength) {
    const n = Math.abs(choice);

    if (choicesLength < 3) {
        return n === 1 ? 0 : 1;
    }

    if (n === 1) {
        return 0;
    }

    const mod10 = n % 10;
    const mod100 = n % 100;

    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
        return 1;
    }

    return 2;
}

/**
 * Pick the plural form for French and Portuguese, where 0 is singular as well as
 * 1: "0 crédit", "1 crédit", "2 crédits". vue-i18n's default would say "0 crédits".
 *
 * @param {number} choice
 * @param {number} choicesLength
 * @returns {number}
 */
export function zeroIsOnePlural(choice, choicesLength) {
    const n = Math.abs(choice);

    // A three-form message ("none | one | many") is vue-i18n's own convention;
    // answer it as vue-i18n's default would.
    if (choicesLength > 2) {
        return n ? Math.min(n, 2) : 0;
    }

    if (choicesLength < 2) {
        return 0;
    }

    return n < 2 ? 0 : 1;
}

/**
 * The plural rules vue-i18n gets per locale (v0.46.0, for the credits name and any
 * other counted text). English needs none - its default one/other is right, and
 * so is it for German, Spanish, Italian and Turkish (v0.54.0).
 *
 * @returns {Record<string, (choice: number, choicesLength: number) => number>}
 */
function pluralRules() {
    return {
        uk: eastSlavicPlural,
        ru: eastSlavicPlural,
        be: eastSlavicPlural,
        pl: polishPlural,
        fr: zeroIsOnePlural,
        pt: zeroIsOnePlural,
    };
}

/**
 * Install i18n into the app and expose translation globally.
 *
 * Preserves the legacy ergonomics so existing host code keeps working:
 *   - `{{ $t('key') }}` in any template, no import (Vue global property);
 *   - `t(...)` for plain, non-component JS via `globalThis.t`.
 *
 * Inside the package itself, prefer the `useT()` composable over the globals.
 *
 * @param {import('vue').App} app
 * @param {object} pageProps  `props.initialPage.props` from Inertia setup
 * @returns {import('vue-i18n').I18n}
 */
export function installI18n(app, pageProps = {}) {
    const i18n = createAppI18n(pageProps);

    app.use(i18n);

    const translate = (...args) => i18n.global.t(...args);

    // Templates: `{{ $t('key') }}` with no import.
    app.config.globalProperties.$t = translate;
    // Plain JS outside components (legacy compatibility).
    globalThis.t = translate;
    // For resources/js/corrections.js, which a page loads apart from the bundle: a text of the program is told by its phrase.
    globalThis.laraFoundryPhrases = () => i18n.global.getLocaleMessage(i18n.global.locale.value);

    // Keep the active locale in sync with what the backend re-shares on every
    // Inertia visit. The LocaleSwitcher POSTs to change the session locale and
    // redirects back; `HandleInertiaRequests` then shares the new `locale` and
    // `translations` on the response. Without this bridge those props would land
    // but vue-i18n — built once at boot — would keep rendering the old language
    // until a full page reload (F5). Registering the freshly-shared messages here
    // is also what lets a host ship only the active language to the client.
    //
    // Bind both events: `success` covers server responses (the switch itself,
    // reloads, partial reloads); `navigate` covers history back/forward and
    // bfcache restores, which fire `navigate` only (no `success`). Both carry the
    // same `{ detail: { page } }` payload and `applyLocaleFromProps` is
    // idempotent, so the overlap on a normal forward visit is harmless.
    //
    // The page drawn is kept for resources/js/corrections.js, as the phrases above.
    let component = '';
    globalThis.laraFoundryPage = () => component;
    const sync = (event) => {
        component = event.detail.page?.component ?? component;
        applyLocaleFromProps(i18n, event.detail.page?.props ?? {});
    };
    router.on('success', sync);
    router.on('navigate', sync);

    return i18n;
}

/**
 * Adopt the locale and messages carried by an Inertia page's shared props.
 *
 * Registers the shared `translations` under the shared `locale` (so a language
 * the client has not seen yet gets its messages) and then activates that locale.
 * A no-op when no `locale` prop is present.
 *
 * @param {import('vue-i18n').I18n} i18n
 * @param {object} pageProps
 */
function applyLocaleFromProps(i18n, pageProps = {}) {
    const locale = pageProps.locale;
    if (!locale) {
        return;
    }

    if (pageProps.translations) {
        i18n.global.setLocaleMessage(locale, pageProps.translations);
    }

    if (i18n.global.locale.value !== locale) {
        i18n.global.locale.value = locale;
    }
}
