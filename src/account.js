import './style.css';
import './theme.js';
import { supabase, api, ApiError, signOut, LOGIN_PATH, loginUrl, isMemberSession } from './beta/api.js';
import { lang, LANGS, setLang, locale, t, applyI18n, sitePath } from './beta/i18n.js';
import { themeChoice, setTheme } from './theme.js';

// Settings: subscription management (terms 제11조: cancelling must be no harder than subscribing).
// Everything comes from GET /me (subscription, paid_source); changes go through
// POST /subscription/cancel | resume.

document.title = t('account.page-title');
applyI18n();

// Display settings: segmented choices (the .tier-toggle look). Theme applies at once; language reloads the page.
function segmented(container, options, current, onPick) {
    const buttons = options.map(([value, label]) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('role', 'radio');
        btn.setAttribute('aria-checked', String(value === current));
        btn.textContent = label;
        btn.addEventListener('click', () => {
            buttons.forEach(b => b.setAttribute('aria-checked', String(b === btn)));
            onPick(value);
        });
        return btn;
    });
    container.replaceChildren(...buttons);
}

segmented(document.getElementById('theme-choice'),
    ['system', 'light', 'dark'].map(v => [v, t(`settings.theme.${v}`)]), themeChoice(), setTheme);
const LANG_NAMES = { ko: '한국어', en: 'English', ja: '日本語' };
segmented(document.getElementById('lang-choice'),
    LANGS.map(code => [code, LANG_NAMES[code]]), lang, (code) => { if (code !== lang) setLang(code); });

const bodyEl = document.getElementById('account-body');
const loadingEl = document.getElementById('account-loading');
const errorEl = document.getElementById('account-error');

const dateFormat = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', day: 'numeric' });
const formatDate = (iso) => dateFormat.format(new Date(iso));
const formatPrice = (amount, currency) => new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount);

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function show(state) {
    loadingEl.classList.toggle('hidden', state !== 'loading');
    errorEl.classList.toggle('hidden', state !== 'error');
    bodyEl.classList.toggle('hidden', state !== 'body');
    bodyEl.classList.toggle('flex', state === 'body');
}

function handleAuthError(error) {
    if (error instanceof ApiError && error.status === 401) {
        signOut();
        return true;
    }
    return false;
}

// label / value rows
function details(rows) {
    const dl = el('dl', 'account-details');
    rows.forEach(([label, value]) => dl.append(el('dt', null, label), el('dd', null, value)));
    return dl;
}

function card(label) {
    const section = el('section', 'account-card');
    section.appendChild(el('p', 'account-label', label));
    return section;
}

function subscriptionCard(sub) {
    const section = card(t('account.plan'));
    const head = el('div', 'flex flex-wrap items-baseline justify-between gap-2');
    head.appendChild(el('h2', 'text-xl font-bold text-white', t('account.plan.paid')));
    head.appendChild(el('span', 'text-slate-300 tabular-nums', t('account.price', { price: formatPrice(sub.amount, sub.currency) })));
    section.appendChild(head);

    const end = formatDate(sub.current_period_end);
    section.appendChild(details([
        [t('account.provider'), t(`account.provider.${sub.provider}`)],
        sub.cancel_at_period_end ? [t('account.ends-on'), end] : [t('account.next-billing'), end],
    ]));
    if (sub.cancel_at_period_end) section.appendChild(el('p', 'account-note', t('account.canceled-note', { date: end })));
    else if (sub.status === 'past_due') section.appendChild(el('p', 'account-note account-note-warn', t('account.past-due-note', { date: end })));

    const actions = el('div', 'account-actions');
    const failure = el('p', 'hidden text-red-400 text-sm');
    if (sub.cancel_at_period_end) {
        actions.appendChild(el('p', 'text-sm text-slate-400', t('account.resume.desc', { date: end })));
        const resume = el('button', 'account-btn account-btn-primary', t('account.resume'));
        resume.type = 'button';
        resume.addEventListener('click', () => changeRenewal('/subscription/resume', [resume], failure));
        actions.appendChild(resume);
    } else {
        const cancel = el('button', 'account-btn', t('account.cancel'));
        cancel.type = 'button';
        cancel.addEventListener('click', () => {
            // One confirmation step, nothing more (terms 제11조)
            const confirmBox = el('div', 'account-confirm');
            confirmBox.appendChild(el('p', null, t('account.cancel.confirm-text', { date: end })));
            const reasons = cancelReasons();
            confirmBox.appendChild(reasons.node);
            const row = el('div', 'flex flex-wrap gap-2');
            const yes = el('button', 'account-btn account-btn-danger', t('account.cancel.confirm'));
            yes.type = 'button';
            const back = el('button', 'account-btn', t('account.cancel.back'));
            back.type = 'button';
            yes.addEventListener('click', () => changeRenewal('/subscription/cancel', [yes, back], failure, reasons.value()));
            back.addEventListener('click', () => confirmBox.replaceWith(cancel));
            row.append(yes, back);
            confirmBox.appendChild(row);
            cancel.replaceWith(confirmBox);
        });
        actions.appendChild(cancel);
    }
    // Creem keeps the card: change it (or pay a failed renewal) on Creem's customer portal
    if (sub.provider === 'creem') {
        const pastDue = sub.status === 'past_due';
        const update = el('button', `account-btn${pastDue ? ' account-btn-primary' : ''}`, t('account.payment-method'));
        update.type = 'button';
        update.addEventListener('click', () => openPaymentMethod(update, failure));
        if (pastDue) actions.prepend(update);
        else actions.appendChild(update);
    }
    actions.appendChild(failure);
    section.appendChild(actions);
    return section;
}

// Why they cancel: optional, inside the one confirmation step - skipping it cancels all the same (terms 제11조)
const CANCEL_REASONS = ['too_expensive', 'not_using', 'missing_data', 'inaccurate', 'switching', 'other'];

function cancelReasons() {
    const fieldset = el('fieldset', 'account-reasons');
    fieldset.appendChild(el('legend', null, t('account.cancel.reason.title')));
    CANCEL_REASONS.forEach(reason => {
        const label = el('label', 'account-reason');
        const input = el('input');
        input.type = 'radio';
        input.name = 'cancel-reason';
        input.value = reason;
        label.append(input, el('span', null, t(`account.cancel.reason.${reason}`)));
        fieldset.appendChild(label);
    });
    const comment = el('textarea', 'account-reason-comment');
    comment.rows = 2;
    comment.maxLength = 1000;
    comment.placeholder = t('account.cancel.reason.comment');
    comment.setAttribute('aria-label', t('account.cancel.reason.comment'));
    fieldset.appendChild(comment);
    return {
        node: fieldset,
        value: () => ({
            reason: fieldset.querySelector('input[name="cancel-reason"]:checked')?.value ?? null,
            comment: comment.value.trim() || null,
        }),
    };
}

function grantCard() {
    const section = card(t('account.plan'));
    section.appendChild(el('h2', 'text-xl font-bold text-white', t('account.plan.grant')));
    section.appendChild(el('p', 'account-note', t('account.plan.grant.desc')));
    return section;
}

// Launch event: paid features for a number of questions until a date, then free again
function eventCard(event) {
    const section = card(t('account.plan'));
    section.appendChild(el('h2', 'text-xl font-bold text-white', t('account.plan.event')));
    section.appendChild(details([
        [t('account.event.left'), t('account.event.left.value', {
            left: Math.max(0, event.total - event.used).toLocaleString(locale),
            total: event.total.toLocaleString(locale),
        })],
        [t('account.event.until'), t('account.event.until.value', { date: formatDate(event.expires_at) })],
    ]));
    section.appendChild(el('p', 'account-note', t('account.plan.event.desc')));
    const link = el('a', 'account-btn account-btn-primary', t('account.plan.see-pricing'));
    link.href = sitePath('/pricing/');
    const actions = el('div', 'account-actions');
    actions.appendChild(link);
    section.appendChild(actions);
    return section;
}

function freeCard(previous, event) {
    const section = card(t('account.plan'));
    section.appendChild(el('h2', 'text-xl font-bold text-white', t('account.plan.free')));
    section.appendChild(el('p', 'account-note', t('account.plan.free.desc')));
    if (previous) {
        section.appendChild(el('p', 'account-note', t('account.plan.free.expired', { date: formatDate(previous.current_period_end) })));
    } else if (event) {
        section.appendChild(el('p', 'account-note', t('account.plan.event.ended')));
    }
    const link = el('a', 'account-btn account-btn-primary', t('account.plan.see-pricing'));
    link.href = sitePath('/pricing/');
    const actions = el('div', 'account-actions');
    actions.appendChild(link);
    section.appendChild(actions);
    return section;
}

function render(me) {
    const sub = me.subscription;
    const nodes = [];

    const accountCard = card(t('account.signed-in-as'));
    accountCard.appendChild(el('p', 'text-white break-all', me.email || ''));
    nodes.push(accountCard);

    if (sub?.active) nodes.push(subscriptionCard(sub));
    else if (me.paid_source === 'grant') nodes.push(grantCard());
    else if (me.paid_source === 'event' && me.event) nodes.push(eventCard(me.event));
    else nodes.push(freeCard(sub, me.event));

    if (me.monthly_limit != null) {
        const usage = card(t('account.usage'));
        usage.appendChild(el('p', 'text-white tabular-nums', t('account.usage.value', {
            used: (me.used_this_month ?? 0).toLocaleString(locale),
            limit: me.monthly_limit.toLocaleString(locale),
        })));
        nodes.push(usage);
    }

    if (sub && sub.provider !== 'manual') {
        const refund = el('p', 'text-sm text-slate-500 leading-relaxed px-1');
        refund.innerHTML = t('account.refund', { refund: sitePath('/terms/#refund') });
        nodes.push(refund);
    }

    nodes.push(sharesCard());

    bodyEl.replaceChildren(...nodes);
    show('body');
}

// Shared conversations (GET /shares): open each link, or turn it off (asks once more)
function sharesCard() {
    const section = card(t('account.shares'));
    const list = el('div', 'share-list');
    const spinner = el('div', 'flex justify-center py-4');
    spinner.appendChild(el('span', 'beta-spinner beta-spinner-sm'));
    list.appendChild(spinner);
    section.appendChild(list);
    api('/shares').then(({ items }) => {
        if (!items.length) {
            list.replaceChildren(el('p', 'text-sm text-slate-400 leading-relaxed', t('account.shares.empty')));
            return;
        }
        list.replaceChildren(...items.map(item => shareRow(item, list)));
    }).catch(error => {
        if (handleAuthError(error)) return;
        console.error(error);
        list.replaceChildren(el('p', 'text-sm text-slate-400', t('account.shares.failed')));
    });
    return section;
}

function shareRow(item, list) {
    const row = el('div', 'share-row');
    const text = el('div', 'min-w-0 flex-1');
    const title = el('a', 'share-row-title', item.title || '');
    title.href = `/app/?s=${item.token}`;
    text.append(title, el('p', 'share-row-meta', t('app.share.meta', {
        count: item.count.toLocaleString(locale),
        date: formatDate(item.updated_at),
        views: item.views.toLocaleString(locale),
    })));
    const off = el('button', 'account-btn account-btn-danger share-row-off', t('app.share.off'));
    off.type = 'button';
    let armed = false;
    off.addEventListener('click', async () => {
        if (!armed) {
            armed = true;
            off.textContent = t('app.share.off.confirm');
            return;
        }
        off.disabled = true;
        try {
            await api(`/threads/${item.thread_id}/share`, { method: 'DELETE' });
            row.remove();
            if (!list.children.length) list.appendChild(el('p', 'text-sm text-slate-400 leading-relaxed', t('account.shares.empty')));
        } catch (error) {
            if (handleAuthError(error)) return;
            console.error(error);
            off.disabled = false;
            off.textContent = t('app.share.off');
            armed = false;
            if (!text.querySelector('.share-row-error')) {
                text.appendChild(el('p', 'share-row-meta share-row-error', t('account.action-failed')));
            }
        }
    });
    row.append(text, off);
    return row;
}

async function changeRenewal(path, buttons, failure, body) {
    buttons.forEach(btn => { btn.disabled = true; });
    const label = buttons[0].textContent;
    buttons[0].textContent = t('account.working');
    failure.classList.add('hidden');
    try {
        await api(path, { method: 'POST', body });
        render(await api('/me'));
    } catch (error) {
        if (handleAuthError(error)) return;
        console.error(error);
        failure.textContent = t('account.action-failed');
        failure.classList.remove('hidden');
        buttons.forEach(btn => { btn.disabled = false; });
        buttons[0].textContent = label;
    }
}

// The link expires, so it is asked for on each click
async function openPaymentMethod(button, failure) {
    button.disabled = true;
    const label = button.textContent;
    button.textContent = t('account.working');
    failure.classList.add('hidden');
    try {
        const { url } = await api('/subscription/payment-method', { method: 'POST' });
        window.location.href = url;
    } catch (error) {
        if (handleAuthError(error)) return;
        console.error(error);
        failure.textContent = t('account.action-failed');
        failure.classList.remove('hidden');
        button.disabled = false;
        button.textContent = label;
    }
}

async function load() {
    show('loading');
    try {
        render(await api('/me'));
    } catch (error) {
        if (handleAuthError(error)) return;
        console.error(error);
        show('error');
    }
}

async function init() {
    const { data: { session } } = await supabase.auth.getSession();
    // A guest (anonymous session) has no account page
    if (!isMemberSession(session)) {
        window.location.replace(LOGIN_PATH);
        return;
    }
    load();
}

supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') window.location.replace(loginUrl());
});

document.getElementById('logout-btn').addEventListener('click', signOut);
document.getElementById('account-retry').addEventListener('click', load);

init();
