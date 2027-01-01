import './style.css';
import './theme.js';
import { polyfillCountryFlagEmojis } from 'country-flag-emoji-polyfill';
import flagFontUrl from 'country-flag-emoji-polyfill/dist/TwemojiCountryFlags.woff2?url';
import {
    supabase, api, ApiError, signOut, LOGIN_PATH, APP_PATH, loginUrl,
    GUEST_MODE, GUEST_USED, GUEST_BUSY, isMemberSession, guestSession, turnstileToken,
    guestAsked, markGuestAsked,
} from './beta/api.js';
import { VIEW_CURRENCIES, moneyCell, hasToggle } from './beta/money.js';
import { createFormatter, shownColumns } from './beta/display.js';
import { lang, locale, t, applyI18n, sitePath } from './beta/i18n.js';
import { exampleQuestions } from './beta/examples.js';
import { withCountry, withChart, colKey, arrange, moved, sortedRows } from './beta/tableOrder.js';
import { columnDrag } from './beta/columnDrag.js';
import { lockScrollAxis } from './beta/scrollAxis.js';
import { rowFilings, tableFilings, filingLabel, systemName, refLink, refTopic, STATEMENTS, TOPICS } from './beta/sources.js';
import { renderPatternChart } from './beta/patternChart.js';
import { takeLink, forgetLink } from './beta/link.js';
import { adScreenFor } from './beta/adScreens.js';
import { track, trackSignUp } from './track.js';

// Windows has no flag glyphs (🇰🇷 shows as "KR"): the flags-only Twemoji font, loaded there alone
polyfillCountryFlagEmojis('Twemoji Country Flags', flagFontUrl);

applyI18n();
document.getElementById('home-link').href = sitePath('/');

const VIEWS = ['loading', 'start', 'pending', 'blocked', 'error', 'query'];
const startedKey = (userId) => `ollarai-beta-started:${userId}`;

const queryForm = document.getElementById('query-form');
const queryInput = document.getElementById('query-input');
const querySubmit = document.getElementById('query-submit');
const resultsEl = document.getElementById('results');

let me = null;
let busy = false;

function showView(name) {
    VIEWS.forEach(v => document.getElementById(`view-${v}`).classList.toggle('hidden', v !== name));
    if (name === 'query') {
        if (ad && !adOpen && isGuest()) openAd();
        autoResize();  // a link's question was put in while the box was hidden
        if (!adOpen) queryInput.focus();  // on an ad's screen it would scroll past the answer (and open the keyboard)
    }
}

function storageGet(key) {
    try { return localStorage.getItem(key); } catch { return null; }
}

function storageSet(key, value) {
    try { localStorage.setItem(key, value); } catch { /* storage blocked */ }
}

// ---------- guest ----------
// Signed out with VITE_GUEST_MODE on: one question without signing in (src/beta/api.js
// GUEST_MODE). Before it there's no session - me is the stand-in below; the question signs in as an
// anonymous user, whose /me says is_guest and guest_left. Asking again opens #guest-dialog.

const GUEST_ME = { is_guest: true, status: 'approved', tier: 'free', guest_left: 1 };
const isGuest = () => !!me?.is_guest;
const guestLeft = () => isGuest() && me.guest_left > 0;
const guestLoginUrl = () => `${LOGIN_PATH}?lang=${lang}`;

const guestDialog = document.getElementById('guest-dialog');
guestDialog.querySelector('[data-action="cancel"]').addEventListener('click', () => guestDialog.close());
guestDialog.querySelector('[data-action="confirm"]').addEventListener('click', () => {
    window.location.href = guestLoginUrl();
});
guestDialog.addEventListener('click', (e) => {
    if (e.target === guestDialog) guestDialog.close();
});
document.getElementById('guest-login').href = guestLoginUrl();
// Terms 제5조: a non-member's question is under the terms and the privacy policy, linked where it's asked
document.getElementById('guest-agree').innerHTML = t('app.guest.agree', { terms: sitePath('/terms/'), privacy: sitePath('/privacy/') });
document.querySelectorAll('.site-info [data-path]').forEach(link => { link.href = sitePath(link.dataset.path); });

// Under the guest's answer: sign in to keep asking
function guestCta() {
    const box = el('div', 'guest-cta');
    box.appendChild(el('i', 'fas fa-circle-info mt-0.5'));
    const p = el('p', null, t('app.guest.cta') + ' ');
    const link = el('a', 'font-semibold text-primary whitespace-nowrap');
    link.href = guestLoginUrl();
    link.appendChild(el('span', null, t('app.guest.cta.link')));
    link.append(' ');
    link.appendChild(el('i', 'fas fa-arrow-right text-xs'));
    p.appendChild(link);
    box.appendChild(p);
    return box;
}

// ---------- account ----------

// Free accounts see how many questions are left today from 80% of the daily cap on
const FREE_WARN_RATIO = 0.8;

function renderAccount() {
    const guest = isGuest();
    // An ad's visitor first sees what it does: the limit and signing in wait for the first answer (the menu has "Log in")
    const quiet = guest && (adOpen || adWaiting);
    const account = document.getElementById('account');
    account.classList.toggle('hidden', guest);
    account.classList.toggle('flex', !guest);
    document.getElementById('guest-login').classList.toggle('hidden', !guest || quiet);
    if (guest) showSidebar();
    document.getElementById('guest-note').classList.toggle('hidden', !guestLeft() || quiet);
    const emailEl = document.getElementById('account-email');
    emailEl.textContent = me.email || '';
    emailEl.classList.toggle('md:inline', !!me.email);

    // The daily cap (free_daily_limit - a free account's day, a subscriber / grant's daily ceiling; none for an
    // internal account or a guest) and the month's (monthly_limit), shown only once FREE_WARN_RATIO of one is used.
    const badge = document.getElementById('usage-badge');
    // Each badge has a full text (desktop, and the tooltip) and a short one for mobile
    let badgeText = null;
    let badgeShort = null;
    if (guest) {
        if (guestLeft() && !quiet) {
            badgeText = t('app.guest.badge');
            badgeShort = t('app.guest.badge.short');
        }
    } else if (me.status === 'approved') {
        // whichever cap is nearer: the day's, or the month's (monthly_limit - a free account's from 2026-12-27 too)
        const dayLeft = me.free_daily_limit != null && me.free_used_today >= me.free_daily_limit * FREE_WARN_RATIO
            ? Math.max(0, me.free_daily_limit - me.free_used_today) : null;
        const monthLeft = me.monthly_limit != null && (me.used_this_month ?? 0) >= me.monthly_limit * FREE_WARN_RATIO
            ? Math.max(0, me.monthly_limit - (me.used_this_month ?? 0)) : null;
        const byMonth = monthLeft != null && (dayLeft == null || monthLeft < dayLeft);
        const left = byMonth ? monthLeft : dayLeft;
        if (left != null) {
            const n = left.toLocaleString(locale);
            badgeText = left > 0 ? t(byMonth ? 'app.usage.month-left' : 'app.usage.free-left', { n })
                                 : t(byMonth ? 'app.usage.month-none' : 'app.usage.free-none');
            badgeShort = t('app.usage.free-left.short', { n });
        }
    }
    badge.classList.toggle('hidden', !badgeText);
    if (badgeText) {
        document.getElementById('usage-badge-full').textContent = badgeText;
        document.getElementById('usage-badge-short').textContent = badgeShort;
        badge.title = badgeText;
    }
}

function routeByStatus() {
    if (me.status === 'approved') {
        showView('query');
        if (!threadsStarted && !isGuest()) startThreads();
        return;
    }
    if (me.status === 'blocked') return showView('blocked');
    // pending: the first visit shows the start screen, later visits go straight to the waiting screen
    showView(storageGet(startedKey(me.id)) ? 'pending' : 'start');
}

async function loadMe() {
    const { data: { session } } = await supabase.auth.getSession();
    me = await api('/me');
    // A guest's anonymous user, whatever /me says: never the account menu or a free account's daily cap
    if (session?.user?.is_anonymous) {
        me.is_guest = true;
        me.guest_left ??= 0;
        // Kept for this browser's later visits signed out (src/beta/api.js GUEST_ASKED_KEY)
        if (me.guest_left === 0) markGuestAsked();
    }
    renderAccount();
    return me;
}

function handleAuthError(error) {
    if (error instanceof ApiError && error.status === 401) {
        signOut();
        return true;
    }
    return false;
}

async function init() {
    const { data: { session } } = await supabase.auth.getSession();
    if (!isMemberSession(session)) {
        if (!GUEST_MODE) {
            // A shared conversation opens for anyone; asking from it goes to sign in (no question left)
            if (sharedToken) {
                me = { ...GUEST_ME, guest_left: 0 };
                renderAccount();
                showView('query');
                openShared(sharedToken);
                return;
            }
            window.location.replace(LOGIN_PATH);
            return;
        }
        // A guest who hasn't asked yet: no session until the question (an anonymous one goes on to /me)
        if (!session) {
            me = { ...GUEST_ME, guest_left: guestAsked() ? 0 : 1 };
            renderAccount();
            showView('query');
            if (sharedToken) openShared(sharedToken);
            return;
        }
    }

    showView('loading');
    try {
        await loadMe();
        if (!isGuest()) trackSignUp(session.user);
        routeByStatus();
        if (sharedToken && me.status === 'approved') openShared(sharedToken);
    } catch (error) {
        if (handleAuthError(error)) return;
        console.error(error);
        document.getElementById('view-error-message').textContent = errorMessage(error);
        showView('error');
    }
}

supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') window.location.replace(loginUrl());
});

document.getElementById('logout-btn').addEventListener('click', signOut);
document.getElementById('error-retry-btn').addEventListener('click', init);

document.getElementById('start-btn').addEventListener('click', () => {
    storageSet(startedKey(me.id), '1');
    showView('pending');
});

document.getElementById('pending-refresh-btn').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const hint = document.getElementById('pending-hint');
    btn.disabled = true;
    hint.classList.add('hidden');
    try {
        await loadMe();
        if (me.status === 'pending') hint.classList.remove('hidden');
        else routeByStatus();
    } catch (error) {
        if (!handleAuthError(error)) {
            hint.textContent = errorMessage(error);
            hint.classList.remove('hidden');
        }
    } finally {
        btn.disabled = false;
    }
});

// ---------- conversations ----------
// Members: every question is asked in a conversation (the server's query_history.thread_id). The sidebar
// lists them (GET /threads); opening one shows its questions (GET /threads/{id}) at ?t=<id>, and a question
// typed there follows its last answer (previous_history_id). "새 질문" starts a new conversation. Guests
// have their one question and no conversations: their sidebar says to sign in (threadsStarted stays false).

const THREADS_PAGE_SIZE = 30;
const threadSidebar = document.getElementById('thread-sidebar');
const threadBackdrop = document.getElementById('thread-backdrop');
const threadToggle = document.getElementById('thread-toggle');
const threadListEl = document.getElementById('thread-list');
const threadStatus = document.getElementById('thread-status');
const threadMore = document.getElementById('thread-more');
const queryTitle = document.getElementById('query-title');

let threadsStarted = false;
let threads = [];          // {thread_id, title, count, last_at}, the one asked in last first
let threadsBefore = null;  // GET /threads ?before= for the next page
let currentThread = null;  // the open conversation's id; null: a new one (the next question starts it)
let threadLastId = null;   // its newest question's history id: what a typed question follows
let threadLoad = 0;        // bumped per open, so a slow GET /threads/{id} doesn't land in another one

function showSidebar() {
    document.body.classList.add('has-threads');
    threadSidebar.classList.remove('hidden');
    threadToggle.classList.remove('hidden');
    threadToggle.classList.add('flex');
    syncNavHeight();
    if (isGuest()) renderThreads();
}

function startThreads() {
    threadsStarted = true;
    showSidebar();
    loadThreads();
    const id = threadFromUrl();
    if (id && !sharedToken) openThread(id, false);
}

// The sidebar sits under the sticky nav, whose height changes with the badge / breakpoints
const nav = document.querySelector('nav');
function syncNavHeight() {
    document.documentElement.style.setProperty('--nav-h', `${nav.offsetHeight}px`);
}
window.addEventListener('resize', syncNavHeight);

function threadFromUrl() {
    const id = Number(new URLSearchParams(window.location.search).get('t'));
    return Number.isInteger(id) && id > 0 ? id : null;
}

// ?t=<conversation> or ?s=<shared link> (one at a time)
function setThreadUrl(id, push, share = null) {
    const params = new URLSearchParams(window.location.search);
    if (id) params.set('t', id);
    else params.delete('t');
    if (share) params.set('s', share);
    else params.delete('s');
    const query = params.toString();
    const url = window.location.pathname + (query ? `?${query}` : '');
    if (url === window.location.pathname + window.location.search) return;
    window.history[push ? 'pushState' : 'replaceState'](null, '', url);
}

window.addEventListener('popstate', () => {
    if (busy) return;
    const share = shareFromUrl();
    if (share) return openShared(share);
    if (!threadsStarted) {
        if (sharedToken) leaveShared();
        return;
    }
    const id = threadFromUrl();
    if (id) openThread(id, false);
    else newThread(false);
});

async function loadThreads(more = false) {
    threadMore.disabled = true;
    threadStatus.classList.add('hidden');
    try {
        const params = new URLSearchParams({ limit: THREADS_PAGE_SIZE });
        if (more && threadsBefore) params.set('before', threadsBefore);
        const page = await api(`/threads?${params}`);
        // A conversation asked in meanwhile is already on top: a page never repeats one
        const known = new Set(threads.map(x => x.thread_id));
        threads = more ? threads.concat(page.items.filter(x => !known.has(x.thread_id))) : page.items;
        threadsBefore = page.next_before;
        renderThreads();
    } catch (error) {
        if (handleAuthError(error)) return;
        console.error(error);
        threadStatus.textContent = t('app.threads.failed');
        threadStatus.classList.remove('hidden');
    } finally {
        threadMore.disabled = false;
    }
}

threadMore.addEventListener('click', () => loadThreads(true));
threadStatus.addEventListener('click', () => loadThreads(threads.length > 0));

// Today / yesterday / the last 7 days / earlier, by the last question asked in it
function threadGroup(lastAt) {
    const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const days = Math.round((day(new Date()) - day(new Date(lastAt))) / 86400000);
    if (days <= 0) return 'today';
    if (days === 1) return 'yesterday';
    if (days < 7) return 'week';
    return 'older';
}

function renderThreads() {
    threadListEl.replaceChildren();
    let group = null;
    threads.forEach(thread => {
        const g = threadGroup(thread.last_at);
        if (g !== group) {
            group = g;
            threadListEl.appendChild(el('p', 'thread-group', t(`app.threads.${g}`)));
        }
        const item = el('button', 'thread-item');
        item.type = 'button';
        item.title = thread.title;
        item.dataset.thread = thread.thread_id;
        item.appendChild(el('span', 'thread-item-title', thread.title));
        if (thread.count > 1) item.appendChild(el('span', 'thread-item-count', String(thread.count)));
        item.classList.toggle('is-active', thread.thread_id === currentThread);
        if (thread.thread_id === currentThread) item.setAttribute('aria-current', 'true');
        item.addEventListener('click', () => {
            if (busy) return;
            openThread(thread.thread_id, true);
        });
        // Share or delete it, from the list (shown on hover / for the open one)
        const share = el('button', 'thread-row-share');
        share.type = 'button';
        share.title = t('app.share.button');
        share.setAttribute('aria-label', t('app.share.of', { title: thread.title }));
        share.appendChild(el('i', 'fas fa-arrow-up-from-bracket'));
        share.addEventListener('click', () => openShareDialog(thread.thread_id, thread.title));
        const row = el('div', 'thread-row');
        const remove = el('button', 'thread-row-share thread-row-delete');
        remove.type = 'button';
        remove.title = t('app.delete.confirm');
        remove.setAttribute('aria-label', t('app.delete.of', { title: thread.title }));
        remove.appendChild(el('i', 'fas fa-trash-can'));
        remove.addEventListener('click', () => openDeleteDialog(thread));
        row.append(item, share, remove);
        threadListEl.appendChild(row);
    });
    if (!threads.length) {
        const empty = el('p', 'thread-empty', t(isGuest() ? 'app.threads.guest' : 'app.threads.empty'));
        if (isGuest()) {
            const link = el('a', 'block mt-1 font-semibold text-primary', t('app.guest.login'));
            link.href = guestLoginUrl();
            empty.appendChild(link);
        }
        threadListEl.appendChild(empty);
    }
    threadMore.classList.toggle('hidden', !threadsBefore);
}

// A question just answered: its conversation goes on top (a new one with its question as the title)
function touchThread(threadId, question) {
    const found = threads.find(x => x.thread_id === threadId);
    threads = threads.filter(x => x.thread_id !== threadId);
    threads.unshift({
        thread_id: threadId,
        title: found?.title ?? question,
        count: (found?.count ?? 0) + 1,
        last_at: new Date().toISOString(),
    });
    renderThreads();
}

function setDrawer(open) {
    threadSidebar.classList.toggle('is-open', open);
    threadBackdrop.classList.toggle('hidden', !open);
    threadToggle.setAttribute('aria-expanded', String(open));
}
threadToggle.addEventListener('click', () => setDrawer(!threadSidebar.classList.contains('is-open')));
document.getElementById('thread-close').addEventListener('click', () => setDrawer(false));
threadBackdrop.addEventListener('click', () => setDrawer(false));
document.addEventListener('keydown', e => { if (e.key === 'Escape') setDrawer(false); });

// From lg the sidebar is folded: the pointer at the left edge shows it, leaving it folds it again
// (after a moment, so brushing past the edge doesn't flicker it shut)
let peekTimer = null;
function setPeek(open) {
    clearTimeout(peekTimer);
    if (open) {
        threadSidebar.classList.add('is-peek');
        return;
    }
    peekTimer = setTimeout(() => {
        threadSidebar.classList.remove('is-peek');
        // A clicked item keeps focus, and :focus-within would hold it open
        if (threadSidebar.contains(document.activeElement)) document.activeElement.blur();
    }, 250);
}
const threadEdge = document.getElementById('thread-edge');
threadEdge.addEventListener('mouseenter', () => setPeek(true));
threadEdge.addEventListener('mouseleave', () => setPeek(false));
threadEdge.addEventListener('click', () => setPeek(true));
threadSidebar.addEventListener('mouseenter', () => setPeek(true));
threadSidebar.addEventListener('mouseleave', () => setPeek(false));

document.getElementById('thread-new').addEventListener('click', () => {
    if (busy) return;
    // A guest's one answer stays on the page: asking again takes signing in
    if (isGuest() && !guestLeft()) {
        setDrawer(false);
        guestDialog.showModal();
        return;
    }
    newThread(true);
});

function newThread(push) {
    threadLoad++;
    currentThread = null;
    threadLastId = null;
    sharedToken = null;
    sharedOwnThread = null;
    updateShareBtn();
    resultsEl.replaceChildren();
    queryTitle.classList.remove('hidden');
    examplesDismissed = false;
    queryExamples.classList.toggle('hidden', !queryExamples.querySelector('.query-example'));
    setThreadUrl(null, push);
    renderThreads();
    setDrawer(false);
    window.scrollTo({ top: 0 });
    queryInput.focus();
}

async function openThread(id, push) {
    const load = ++threadLoad;
    currentThread = id;
    threadLastId = null;
    sharedToken = null;
    sharedOwnThread = null;
    updateShareBtn();
    setThreadUrl(id, push);
    renderThreads();
    setDrawer(false);
    queryTitle.classList.add('hidden');
    examplesDismissed = true;
    queryExamples.classList.add('hidden');
    const loading = el('div', 'flex justify-center py-16');
    loading.appendChild(el('span', 'beta-spinner'));
    resultsEl.replaceChildren(loading);
    window.scrollTo({ top: 0 });
    try {
        const page = await api(`/threads/${id}`);
        if (load !== threadLoad) return;
        resultsEl.replaceChildren(...page.items.map(item => historyCard(item).el));
        threadLastId = page.items[0]?.id ?? null;
    } catch (error) {
        if (handleAuthError(error)) return;
        if (load !== threadLoad) return;
        // Gone (deleted, or kept 180 days) or not this account's: a new conversation instead
        if (error instanceof ApiError && error.status === 404) {
            threads = threads.filter(x => x.thread_id !== id);
            newThread(false);
            return;
        }
        console.error(error);
        resultsEl.replaceChildren(notice(t('app.threads.open-failed'), 'error'));
    }
}

// Deleting a conversation (DELETE /threads/{id}), asked first: gone from the list with its shared link.
// The server hides it and removes it with the rest after 180 days.
const deleteDialog = document.getElementById('delete-dialog');
const deleteConfirm = deleteDialog.querySelector('[data-action="confirm"]');
const deleteError = document.getElementById('delete-error');
let deleteTarget = null;  // the conversation asked about
let deleting = false;     // the dialog stays open until the server answers

function openDeleteDialog(thread) {
    if (busy) return;  // a question on its way would be answered into a deleted conversation
    deleteTarget = thread;
    document.getElementById('delete-subject').textContent = thread.title;
    deleteError.classList.add('hidden');
    deleteDialog.showModal();
}

deleteDialog.querySelector('[data-action="cancel"]').addEventListener('click', () => { if (!deleting) deleteDialog.close(); });
deleteDialog.addEventListener('cancel', (e) => { if (deleting) e.preventDefault(); });
deleteDialog.addEventListener('click', (e) => {
    if (e.target === deleteDialog && !deleting) deleteDialog.close();
});

deleteConfirm.addEventListener('click', async () => {
    const id = deleteTarget.thread_id;
    deleting = true;
    deleteConfirm.disabled = true;
    deleteConfirm.textContent = t('app.share.working');
    deleteError.classList.add('hidden');
    try {
        await api(`/threads/${id}`, { method: 'DELETE' }).catch(error => {
            // Already gone (deleted on another device)
            if (!(error instanceof ApiError && error.status === 404)) throw error;
        });
        deleteDialog.close();
        threads = threads.filter(x => x.thread_id !== id);
        myShares = null;
        if (id === currentThread || id === sharedOwnThread) newThread(false);
        else renderThreads();
        if (!threads.length && threadsBefore) loadThreads();
    } catch (error) {
        if (handleAuthError(error)) return;
        console.error(error);
        deleteError.classList.remove('hidden');
    } finally {
        deleting = false;
        deleteConfirm.disabled = false;
        deleteConfirm.textContent = t('app.delete.confirm');
    }
});

// ---------- sharing ----------
// A conversation is shared by link up to its newest answer (POST /threads/{id}/share); anyone with the
// link opens /app/?s=<token> read-only (GET /shared/{token}, no sign-in), as a free account would see it,
// and may ask its questions again with today's data. One link per conversation: sharing again updates it
// (same link), turning it off kills it. A guest shares its one answered question the same way.

const SHARE_TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;
const shareBtn = document.getElementById('share-btn');
const shareDialog = document.getElementById('share-dialog');
const shareSubject = document.getElementById('share-subject');
const shareBody = document.getElementById('share-body');
const shareDate = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', day: 'numeric' });

function shareFromUrl() {
    const token = new URLSearchParams(window.location.search).get('s');
    return token && SHARE_TOKEN_RE.test(token) ? token : null;
}

let sharedToken = shareFromUrl();  // the shared conversation shown (?s=), or null
let sharedOwnThread = null;        // it is one of this member's: its thread id (managed from here)
let guestThread = null;            // a guest's answered question's conversation
let guestQuestion = null;
let myShares = null;               // a member's GET /shares, for "is this link mine?"

const shareUrl = (token) => `${window.location.origin}${APP_PATH}?s=${token}`;

// The conversation the nav's share button acts on, with its title
function shareTarget() {
    if (sharedToken) return sharedOwnThread != null ? { id: sharedOwnThread, title: sharedTitle } : null;
    if (currentThread != null) {
        return { id: currentThread, title: threads.find(x => x.thread_id === currentThread)?.title ?? '' };
    }
    if (guestThread != null) return { id: guestThread, title: guestQuestion };
    return null;
}

function updateShareBtn() {
    const target = shareTarget();
    shareBtn.classList.toggle('hidden', !target);
    shareBtn.setAttribute('aria-label', t(sharedToken ? 'app.share.manage' : 'app.share.button'));
}
shareBtn.addEventListener('click', () => {
    const target = shareTarget();
    if (target) openShareDialog(target.id, target.title);
});

shareDialog.querySelector('[data-action="close"]').addEventListener('click', () => shareDialog.close());
shareDialog.addEventListener('click', (e) => {
    if (e.target === shareDialog) shareDialog.close();
});

let shareDialogLoad = 0;

async function openShareDialog(threadId, title) {
    const load = ++shareDialogLoad;
    shareSubject.textContent = title || '';
    shareSubject.classList.toggle('hidden', !title);
    const spinner = el('div', 'flex justify-center py-6');
    spinner.appendChild(el('span', 'beta-spinner beta-spinner-sm'));
    shareBody.replaceChildren(spinner);
    if (!shareDialog.open) shareDialog.showModal();
    try {
        const info = await api(`/threads/${threadId}/share`);
        if (load === shareDialogLoad) renderShared(threadId, info);
    } catch (error) {
        if (handleAuthError(error) || load !== shareDialogLoad) return;
        if (error instanceof ApiError && error.status === 404) renderNotShared(threadId);
        else shareBody.replaceChildren(shareFailure(t('app.share.failed')));
    }
}

function shareFailure(message) {
    return el('p', 'share-error', message);
}

function shareNotes() {
    const notes = el('ul', 'share-notes');
    const keys = ['app.share.note.public', 'app.share.note.private', 'app.share.note.table',
        isGuest() ? 'app.share.note.guest' : 'app.share.note.kept'];
    keys.forEach(key => notes.appendChild(el('li', null, t(key))));
    return notes;
}

// A request from the dialog: the button shows it working, a failure is said under it
async function shareAction(button, request, done) {
    const label = button.textContent;
    button.disabled = true;
    button.textContent = t('app.share.working');
    shareBody.querySelector('.share-error')?.remove();
    try {
        done(await request());
    } catch (error) {
        if (handleAuthError(error)) return;
        console.error(error);
        button.disabled = false;
        button.textContent = label;
        shareBody.appendChild(shareFailure(t('app.share.failed')));
    }
}

function renderNotShared(threadId) {
    const create = el('button', 'share-primary', t('app.share.create'));
    create.type = 'button';
    create.addEventListener('click', () => shareAction(create,
        () => api(`/threads/${threadId}/share`, { method: 'POST' }),
        (info) => {
            myShares = null;
            renderShared(threadId, info);
            copyShareLink(info.token, shareBody.querySelector('.share-copy'));
        }));
    shareBody.replaceChildren(shareNotes(), create);
}

async function copyShareLink(token, button) {
    try {
        await navigator.clipboard.writeText(shareUrl(token));
    } catch {
        shareBody.querySelector('.share-link input')?.select();
        return;
    }
    if (!button) return;
    button.replaceChildren(el('i', 'fas fa-check'), el('span', null, t('app.share.copied')));
    setTimeout(() => button.replaceChildren(el('i', 'fas fa-link'), el('span', null, t('app.share.copy'))), 2000);
}

function renderShared(threadId, info) {
    const linkRow = el('div', 'share-link');
    const input = el('input');
    input.type = 'text';
    input.readOnly = true;
    input.value = shareUrl(info.token);
    input.setAttribute('aria-label', t('app.share.link'));
    input.addEventListener('focus', () => input.select());
    const copy = el('button', 'share-copy');
    copy.type = 'button';
    copy.append(el('i', 'fas fa-link'), el('span', null, t('app.share.copy')));
    copy.addEventListener('click', () => copyShareLink(info.token, copy));
    linkRow.append(input, copy);
    const nodes = [linkRow];

    nodes.push(el('p', 'share-meta', t('app.share.meta', {
        count: info.count.toLocaleString(locale),
        date: shareDate.format(new Date(info.updated_at)),
        views: info.views.toLocaleString(locale),
    })));

    // Mobile: the OS share sheet (KakaoTalk, messages, ...)
    if (navigator.share) {
        const native = el('button', 'share-secondary');
        native.type = 'button';
        native.append(el('i', 'fas fa-share-nodes'), el('span', null, t('app.share.native')));
        native.addEventListener('click', () => {
            navigator.share({ title: shareSubject.textContent || 'OllarAI', url: shareUrl(info.token) }).catch(() => {});
        });
        nodes.push(native);
    }

    // Asked since it was shared: those stay private until the link is updated
    if (info.newer > 0) {
        const update = el('button', 'share-secondary', t('app.share.update', { n: info.newer.toLocaleString(locale) }));
        update.type = 'button';
        update.addEventListener('click', () => shareAction(update,
            () => api(`/threads/${threadId}/share`, { method: 'POST' }),
            (next) => {
                renderShared(threadId, next);
                if (sharedToken === next.token) openShared(next.token);
            }));
        nodes.push(update);
    }

    if (isGuest()) nodes.push(el('p', 'share-meta', t('app.share.note.guest')));

    // Turning it off asks once more
    const off = el('button', 'share-off', t('app.share.off'));
    off.type = 'button';
    let armed = false;
    off.addEventListener('click', () => {
        if (!armed) {
            armed = true;
            off.textContent = t('app.share.off.confirm');
            return;
        }
        shareAction(off, () => api(`/threads/${threadId}/share`, { method: 'DELETE' }), () => {
            myShares = null;
            if (sharedToken === info.token) {
                shareDialog.close();
                openShared(info.token);
                return;
            }
            renderNotShared(threadId);
            shareBody.prepend(el('p', 'share-done', t('app.share.off.done')));
        });
    });
    nodes.push(off);
    shareBody.replaceChildren(...nodes);
}

// ----- the shared view (?s=) -----

let sharedTitle = '';

// This member's link? (its owner manages it from the page)
async function ownShare(token) {
    if (!threadsStarted) return null;
    try {
        myShares ??= (await api('/shares')).items;
    } catch {
        return null;
    }
    return myShares.find(x => x.token === token) ?? null;
}

async function openShared(token) {
    const load = ++threadLoad;
    sharedToken = token;
    sharedOwnThread = null;
    currentThread = null;
    threadLastId = null;
    if (threadsStarted) renderThreads();
    setDrawer(false);
    updateShareBtn();
    queryTitle.classList.add('hidden');
    examplesDismissed = true;
    queryExamples.classList.add('hidden');
    const loading = el('div', 'flex justify-center py-16');
    loading.appendChild(el('span', 'beta-spinner'));
    resultsEl.replaceChildren(loading);
    window.scrollTo({ top: 0 });
    try {
        const shared = await api(`/shared/${token}`, { auth: false });
        if (load !== threadLoad) return;
        const own = await ownShare(token);
        if (load !== threadLoad) return;
        sharedTitle = shared.title;
        sharedOwnThread = own?.thread_id ?? null;
        updateShareBtn();
        resultsEl.replaceChildren(sharedBanner(shared, own), ...shared.items.map(sharedCard));
    } catch (error) {
        if (load !== threadLoad) return;
        if (error instanceof ApiError && error.status === 404) {
            resultsEl.replaceChildren(sharedGone());
            return;
        }
        console.error(error);
        resultsEl.replaceChildren(notice(t('app.shared.failed'), 'error'));
    }
}

// Asking from a shared conversation leaves it: the question starts a new one of the viewer's own
function leaveShared() {
    threadLoad++;
    sharedToken = null;
    sharedOwnThread = null;
    resultsEl.replaceChildren();
    setThreadUrl(null, false);
    updateShareBtn();
}

function sharedBanner(shared, own) {
    const banner = el('div', 'shared-banner');
    const head = el('p', 'shared-banner-title');
    head.append(el('i', 'fas fa-link'), el('span', null, t(own ? 'app.shared.mine' : 'app.shared.label')));
    banner.appendChild(head);
    banner.appendChild(el('p', 'shared-banner-text', t('app.shared.asof', { date: shareDate.format(new Date(shared.shared_at)) })));
    if (own) {
        const manage = el('button', 'result-retry', t('app.share.manage'));
        manage.type = 'button';
        manage.addEventListener('click', () => openShareDialog(own.thread_id, shared.title));
        banner.appendChild(manage);
    } else {
        banner.appendChild(el('p', 'shared-banner-text', t('app.shared.cta')));
    }
    return banner;
}

function sharedGone() {
    const box = el('div', 'shared-banner');
    const head = el('p', 'shared-banner-title');
    head.append(el('i', 'fas fa-link-slash'), el('span', null, t('app.shared.gone')));
    box.append(head, el('p', 'shared-banner-text', t('app.shared.gone.desc')));
    return box;
}

// A shared answer: read-only (no rows / charts / summaries on request, no thumbs), and its question
// can be asked again here with today's data - a follow-up as the question it was answered as
function sharedCard(item) {
    const card = createResultCard(item.question, item.created_at);
    card.showResponse(item.response, null);
    const question = item.response.follow_up?.rewritten && item.response.follow_up.question_used
        ? item.response.follow_up.question_used : item.question;
    const again = el('button', 'result-retry shared-ask');
    again.type = 'button';
    again.append(el('i', 'fas fa-rotate-right text-xs'), el('span', null, t('app.shared.ask-again')));
    again.addEventListener('click', () => {
        if (busy) return;
        queryInput.value = question;
        questionSource = 'shared';
        autoResize();
        querySubmit.disabled = false;
        window.scrollTo({ top: 0, behavior: 'smooth' });
        queryInput.focus();
    });
    card.el.appendChild(again);
    return card.el;
}

function historyCard(item) {
    const card = createResultCard(item.question, item.created_at);
    if (item.status === 200 && item.response) card.showResponse(item.response, item.id, false, item.feedback);
    else {
        card.showError(errorMessage(new ApiError(item.status, item.error)));
    }
    return card;
}


// ---------- errors ----------

function errorMessage(error) {
    if (!(error instanceof ApiError)) return t('app.err.generic');
    const detailMessage = typeof error.detail === 'string' ? null : error.detail?.message;
    switch (error.status) {
        case 0: return t('app.err.network');
        case 429:
            if (error.detail?.code === GUEST_USED) return t('app.err.guest-used');
            if (error.detail?.code === GUEST_BUSY) return t('app.err.guest-busy');
            if (error.detail?.daily_limit) {
                return t('app.err.daily-limit', { limit: error.detail.daily_limit.toLocaleString(locale) });
            }
            if (error.detail?.monthly_limit) {
                return t('app.err.monthly-limit', { limit: error.detail.monthly_limit.toLocaleString(locale) });
            }
            return t('app.err.rate-limit');
        case 503: return detailMessage || t('app.err.unavailable');
        default: return t('app.err.answer');
    }
}

// ---------- question input ----------

function setBusy(value) {
    busy = value;
    querySubmit.disabled = value || !queryInput.value.trim();
    queryInput.readOnly = value;
}

function autoResize() {
    queryInput.style.height = 'auto';
    queryInput.style.height = Math.min(queryInput.scrollHeight, 240) + 'px';
}

// Where the question in the box came from, sent as /query `source` (the server's
// notice_report.py counts how often a suggestion is picked): an example chip or a
// suggestion button sets it, typing in the box makes it 'typed' again.
let questionSource = 'typed';

// The question the link came with, put in the box and waiting to be asked (src/beta/link.js); its campaign goes
// with the first question asked, also when it was edited.
let link = shareFromUrl() || threadFromUrl() ? null : takeLink(queryInput.maxLength);
if (link) {
    queryInput.value = link.question;
    questionSource = 'link';
    querySubmit.disabled = false;
    track('link_open', { link_campaign: link.campaign });
}

// ---------- an ad's first screen ----------
// A guest who came by an ad that has one (src/beta/adScreens.js): the ad's question with its answer, then its other
// questions, each asked on the tap. The first question closes it, and the page goes on as for every guest.
const ad = link ? adScreenFor(link.campaign, lang) : null;
let adOpen = false;
let adWaiting = false;  // its first question is being answered
const adEl = document.getElementById('ad-screen');
const AD_ROWS = 5;

function openAd() {
    adOpen = true;
    queryInput.value = '';  // answered right here: the box is for a question of their own
    questionSource = 'typed';
    queryInput.placeholder = t('app.ad.placeholder');
    querySubmit.disabled = true;
    queryTitle.classList.add('hidden');
    queryExamples.classList.add('hidden');
    examplesDismissed = true;

    const answer = el('section', 'ad-answer');
    const asked = el('p', 'ad-question');
    asked.append(el('i', 'fas fa-magnifying-glass'), el('span', null, ad.question));
    answer.append(asked, el('p', 'ad-count', t('app.ad.count', { n: ad.rows.length.toLocaleString(locale) })));
    const table = el('table', 'ad-table');
    const head = el('tr');
    head.append(...['company', 'revenue', 'growth'].map(key => {
        const th = el('th', null, t(`app.ad.${key}`));
        th.scope = 'col';
        return th;
    }));
    const thead = el('thead');
    thead.appendChild(head);
    const tbody = el('tbody');
    const money = (millions) => (millions >= 1000
        ? `$${(millions / 1000).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}B`
        : `$${millions.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}M`);
    const addRows = (rows) => tbody.append(...rows.map(([company, revenue, growth]) => {
        const tr = el('tr');
        tr.append(el('td', null, company), el('td', null, money(revenue)),
            el('td', 'ad-growth', `+${growth.toLocaleString(locale, { minimumFractionDigits: 1 })}%`));
        return tr;
    }));
    addRows(ad.rows.slice(0, AD_ROWS));
    table.append(thead, tbody);
    const all = el('button', 'ad-all', t('app.ad.all', { n: ad.rows.length.toLocaleString(locale) }));
    all.type = 'button';
    all.addEventListener('click', () => {
        addRows(ad.rows.slice(AD_ROWS));
        all.remove();
        track('ad_show_all', { link_campaign: link?.campaign });
    });
    answer.append(table, all);

    const tries = el('div', 'ad-tries');
    tries.append(el('p', 'ad-label', t('app.ad.try')), ...ad.tries.map(({ icon, question }) => {
        const btn = el('button', 'ad-try');
        btn.type = 'button';
        btn.append(el('i', `fas ${icon}`), el('span', null, question), el('i', 'fas fa-arrow-right'));
        btn.addEventListener('click', () => {
            if (busy) return;
            queryInput.value = question;  // kept in the box if it fails, to send again
            questionSource = 'example';
            queryForm.requestSubmit();
        });
        return btn;
    }));
    const agree = el('p', 'ad-agree');
    agree.innerHTML = document.getElementById('guest-agree').innerHTML;
    tries.appendChild(agree);

    adEl.replaceChildren(el('h1', 'ad-title', t('app.ad.title')), el('p', 'ad-desc', t('app.ad.desc')), answer, tries,
        el('p', 'ad-note', t('app.ad.note', { date: shareDate.format(new Date(`${ad.asOf}T12:00:00`)) })),
        el('p', 'ad-label', t('app.ad.own')));
    adEl.classList.remove('hidden');
    renderAccount();
}

function closeAd() {
    adOpen = false;
    adWaiting = true;
    adEl.classList.add('hidden');
    renderAccount();
    window.scrollTo({ top: 0 });
}

queryInput.addEventListener('input', () => {
    questionSource = 'typed';
    autoResize();
    querySubmit.disabled = busy || !queryInput.value.trim();
});

queryInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        queryForm.requestSubmit();
    }
});

const queryExamples = document.getElementById('query-examples');
// Set by the first question: chips arriving after it stay hidden
let examplesDismissed = false;
// Server chips go up in random order once /examples answers (or fails)
exampleQuestions(lang).then(questions => {
    const chips = questions.map(question => {
        const btn = el('button', 'query-example', question);
        btn.type = 'button';
        btn.addEventListener('click', () => {
            if (busy) return;
            queryInput.value = btn.textContent.trim();
            questionSource = 'example';
            autoResize();
            querySubmit.disabled = false;
            queryInput.focus();
        });
        return btn;
    });
    // Fisher-Yates shuffle
    for (let i = chips.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [chips[i], chips[j]] = [chips[j], chips[i]];
    }
    queryExamples.append(...chips);
    if (!examplesDismissed) queryExamples.classList.remove('hidden');
});

queryForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const question = queryInput.value.trim();
    if (!question || busy) return;
    if (isGuest() && !guestLeft()) {
        track('guest_limit');
        guestDialog.showModal();
        return;
    }
    const source = questionSource;
    questionSource = 'typed';
    ask(question, true, source);
});

// The answer a typed question may follow up on ("그럼 SK하이닉스는?" after "삼성전자 3분기 영업이익"): the
// open conversation's last one, sent as previous_history_id - the server writes a follow-up as a question
// that stands alone (pipeline/follow_up.py) and leaves an unrelated one as it is.
function previousHistoryId(source) {
    if (source !== 'typed') return null;
    return threadLastId;
}

const hasRows = (response) => (response.queries?.length ? response.queries : [response]).some(q => q.result?.rows?.length);

// fromInput clears the box on success.
async function ask(question, fromInput = false, source = 'typed') {
    setBusy(true);
    if (adOpen) closeAd();
    if (sharedToken) leaveShared();
    examplesDismissed = true;
    queryExamples.classList.add('hidden');
    if (threadsStarted) queryTitle.classList.add('hidden');
    const card = createResultCard(question);
    resultsEl.prepend(card.el);
    const campaign = link?.campaign;
    const asked = { question_source: source, visitor: isGuest() ? 'guest' : 'member', ...(campaign ? { link_campaign: campaign } : {}) };
    track('question_asked', asked);

    try {
        // auto: the server reads the language (any Hangul = ko) - 'ko' sent English / Japanese through Korean MT
        // A guest's question: signed in as an anonymous user first, with a Turnstile token when set up.
        // No follow-up - it has just the one question.
        let headers;
        if (isGuest()) {
            await guestSession();
            const token = await turnstileToken(document.getElementById('guest-check'));
            if (token) headers = { 'X-Turnstile-Token': token };
        }
        const previous = isGuest() ? null : previousHistoryId(source);
        const thread = isGuest() ? null : currentThread;
        const response = await api('/query', { method: 'POST', headers, body: {
            question, language: 'auto',
            // 'link' is the server's to say (a campaign without a source): an API older than it refuses the word
            ...(source === 'link' ? {} : { source }),
            ...(campaign ? { campaign } : {}),
            ...(previous != null ? { previous_history_id: previous } : {}),
            ...(thread != null ? { thread_id: thread } : {}),
        } });
        link = null;
        forgetLink();
        track('question_answered', { ...asked, has_rows: hasRows(response) ? 'yes' : 'no' });
        // Until /me (below) says otherwise: a question without a result is given back by the server
        if (isGuest()) {
            me.guest_left = 0;
            renderAccount();
        }
        card.showResponse(response, response.history_id, true);
        // A guest's answered question: it may share it (the nav's share button)
        if (isGuest() && response.thread_id != null) {
            guestThread = response.thread_id;
            guestQuestion = question;
            updateShareBtn();
        }
        if (threadsStarted && response.thread_id != null) {
            // The first question of a new conversation: it is open now (?t=), and goes on top of the list
            if (currentThread == null) {
                currentThread = response.thread_id;
                setThreadUrl(currentThread, false);
                updateShareBtn();
            }
            if (response.history_id != null) threadLastId = response.history_id;
            touchThread(response.thread_id, question);
        }
        if (fromInput) {
            queryInput.value = '';
            autoResize();
        }
    } catch (error) {
        if (handleAuthError(error)) return;
        if (error instanceof ApiError && error.status === 403 && error.detail?.status) {
            // Approval was revoked / never granted
            me.status = error.detail.status;
            routeByStatus();
            return;
        }
        console.error(error);
        card.showError(errorMessage(error));
        if (threadsStarted && currentThread == null) loadThreads();
        if (isGuest() && error instanceof ApiError && error.detail?.code === GUEST_USED) {
            me.guest_left = 0;
            markGuestAsked();
            renderAccount();
            track('guest_limit');
            guestDialog.showModal();
        }
    } finally {
        setBusy(false);
        if (adWaiting) {
            adWaiting = false;
            renderAccount();
        }
        loadMe().catch(() => {});
    }
}

// ---------- result rendering ----------

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

const timeFormat = new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });

function createResultCard(question, createdAt = new Date()) {
    const root = el('article', 'result-card');
    const header = el('div', 'flex items-start justify-between gap-3 mb-5');
    const titleWrap = el('div', 'min-w-0');
    titleWrap.appendChild(el('h2', 'text-xl md:text-2xl font-semibold text-white leading-snug', question));
    const meta = el('p', 'mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 tabular-nums');
    meta.appendChild(el('span', null, timeFormat.format(new Date(createdAt))));
    titleWrap.appendChild(meta);
    header.appendChild(titleWrap);
    root.appendChild(header);

    const body = el('div', 'flex flex-col gap-6');
    const loading = el('div', 'flex items-center gap-3 text-slate-400 text-sm');
    loading.appendChild(el('span', 'beta-spinner beta-spinner-sm'));
    const loadingText = el('span', null, t('result.loading.analyzing'));
    loading.appendChild(loadingText);
    body.appendChild(loading);
    body.appendChild(el('div', 'skeleton-table'));
    root.appendChild(body);

    // Requests can take ~20s; keep the user posted
    const started = Date.now();
    const timer = setInterval(() => {
        const s = Math.floor((Date.now() - started) / 1000);
        loadingText.textContent = s < 5 ? t('result.loading.analyzing')
            : t(s < 15 ? 'result.loading.querying' : 'result.loading.waiting', { s });
    }, 1000);

    return {
        el: root,
        // live: just asked on this page (not history) - a guest's gets the sign-in call;
        // feedback: the rating already given (history), 1 / -1
        showResponse(response, historyId = response.history_id, live = false, feedback = null) {
            clearInterval(timer);
            // A follow-up answered as the question it was written out to ("그럼 SK하이닉스는?" ->
            // "SK하이닉스 3분기 영업이익 얼마야?"): said under the question, so a misread one is plain to see
            if (response.follow_up?.rewritten && response.follow_up.question_used) {
                const line = el('p', 'result-follow-up');
                line.appendChild(el('i', 'fas fa-reply fa-flip-horizontal'));
                line.appendChild(el('span', 'result-read-label', t('result.follow-up')));
                line.appendChild(el('span', null, response.follow_up.question_used));
                // A narrowing one ("그 중에 ...") answered within the previous answer's companies
                if (response.follow_up.kept_companies) {
                    line.appendChild(el('span', 'result-follow-up-kept',
                        t('result.follow-up.kept', { n: response.follow_up.kept_companies.toLocaleString(locale) })));
                }
                titleWrap.appendChild(line);
            }
            body.replaceChildren();
            const parts = response.is_multi_query && response.queries?.length ? response.queries : [response];
            // No data answers the question itself, the data on what it names follows (server pipeline/data_plan.py):
            // part 0 is the lead line (the card's title is its question already), the rest one answer's reference data
            const planned = response.is_multi_query && (response.notices || []).includes('data_plan');
            parts.forEach((part, i) => {
                const loadAll = historyId != null
                    ? () => api(`/history/${historyId}/rows?part=${i}`) : null;
                const loadSummary = historyId != null ? () => api(`/history/${historyId}/summary?part=${i}`) : null;
                const loadChart = historyId != null
                    ? (key) => api(`/history/${historyId}/chart?part=${i}&key=${encodeURIComponent(key)}`) : null;
                body.appendChild(renderPart(part, response.is_multi_query && !(planned && i === 0),
                    loadAll, loadSummary, loadChart));
                if (planned && i === 0) body.appendChild(el('p', 'result-plan-label', t('result.plan.label')));
            });
            // A guest's answer: sign in to keep asking
            if (live && isGuest()) body.appendChild(guestCta());
            if (historyId != null) body.appendChild(feedbackBar(historyId, feedback));
        },
        showError(message) {
            clearInterval(timer);
            body.replaceChildren(notice(message, 'error'));
        },
    };
}

// Under an answer: 도움이 됐나요? 👍 👎 (POST /history/{id}/feedback). A thumb is saved on the
// click; 👎 then opens a reason and an optional comment, sent with the same rating. Clicking
// the chosen thumb again takes the rating back.
const FEEDBACK_REASONS = ['wrong_numbers', 'misread', 'no_data', 'other'];

function feedbackBar(historyId, initial) {
    const wrap = el('div', 'feedback');
    const row = el('div', 'feedback-row');
    row.appendChild(el('span', null, t('feedback.ask')));
    let current = initial ?? null;
    let detail = null;
    const thumb = (rating, icon, label) => {
        const btn = el('button', 'feedback-thumb');
        btn.type = 'button';
        btn.title = label;
        btn.setAttribute('aria-label', label);
        btn.appendChild(el('i', `fas ${icon}`));
        btn.addEventListener('click', () => choose(rating === current ? null : rating));
        row.appendChild(btn);
        return btn;
    };
    const up = thumb(1, 'fa-thumbs-up', t('feedback.up'));
    const down = thumb(-1, 'fa-thumbs-down', t('feedback.down'));
    const status = el('span', 'feedback-status');
    row.appendChild(status);
    wrap.appendChild(row);

    const paint = () => {
        up.classList.toggle('is-on', current === 1);
        down.classList.toggle('is-on', current === -1);
        up.setAttribute('aria-pressed', String(current === 1));
        down.setAttribute('aria-pressed', String(current === -1));
    };
    paint();

    const send = (body) => api(`/history/${historyId}/feedback`, { method: 'POST', body });

    async function choose(rating) {
        const before = current;
        current = rating;
        paint();
        detail?.remove();
        detail = null;
        status.textContent = '';
        try {
            await send({ rating });
        } catch (error) {
            if (handleAuthError(error)) return;
            current = before;
            paint();
            status.textContent = t('feedback.failed');
            return;
        }
        if (rating === 1) status.textContent = t('feedback.thanks');
        if (rating === -1) wrap.appendChild(detail = feedbackDetail());
    }

    function feedbackDetail() {
        const box = el('div', 'feedback-detail');
        box.appendChild(el('p', 'feedback-detail-title', t('feedback.reason.ask')));
        const chips = el('div', 'clarify-options');
        let reason = null;
        const chipEls = FEEDBACK_REASONS.map(key => {
            const chip = el('button', 'clarify-option', t(`feedback.reason.${key}`));
            chip.type = 'button';
            chip.addEventListener('click', () => {
                reason = reason === key ? null : key;
                chipEls.forEach((c, i) => c.classList.toggle('is-on', FEEDBACK_REASONS[i] === reason));
            });
            chips.appendChild(chip);
            return chip;
        });
        box.appendChild(chips);
        const comment = el('textarea', 'feedback-comment');
        comment.rows = 2;
        comment.maxLength = 1000;
        comment.placeholder = t('feedback.comment');
        box.appendChild(comment);
        const submit = el('button', 'feedback-submit', t('feedback.submit'));
        submit.type = 'button';
        submit.addEventListener('click', async () => {
            submit.disabled = true;
            try {
                await send({ rating: -1, reason, comment: comment.value.trim() || null });
            } catch (error) {
                if (handleAuthError(error)) return;
                submit.disabled = false;
                status.textContent = t('feedback.failed');
                return;
            }
            box.remove();
            detail = null;
            status.textContent = t('feedback.thanks');
        });
        box.appendChild(submit);
        return box;
    }

    return wrap;
}

function notice(message, kind = 'info') {
    const box = el('div', `result-notice result-notice-${kind}`);
    box.appendChild(el('i', kind === 'error' ? 'fas fa-circle-exclamation mt-0.5' : 'fas fa-circle-info mt-0.5'));
    box.appendChild(el('span', null, message));
    return box;
}

function renderPart(part, isMulti, loadAll, loadSummary, loadChart) {
    const wrap = el('section', 'flex flex-col gap-3');
    if (isMulti && part.question) {
        wrap.appendChild(el('h3', 'text-sm font-semibold text-slate-300', part.question));
    }
    if (part.interpretation) {
        wrap.appendChild(interpretationLine(part.interpretation));
    }
    if (part.message) {
        wrap.appendChild(notice(part.message, part.result ? 'warn' : 'info'));
    }
    if (part.clarification?.options?.length) {
        wrap.appendChild(clarificationOptions(part.clarification));
    }
    // A table's summary; for data in place of an answer (server pipeline/data_plan.py) part 0's one paragraph on the
    // question over the planned tables, which carry none of their own
    const summary = (part.result || part.summary) && summaryLine(part.summary, loadSummary);
    if (summary) wrap.appendChild(summary);
    if (part.result) {
        const series = seriesChart(part.result, loadChart);
        if (series) wrap.appendChild(series);
        wrap.appendChild(renderTable(part.result, loadAll, loadChart));
    } else if (!part.message) {
        wrap.appendChild(notice(t('result.not-found'), 'info'));
    }
    return wrap;
}

// How the server read the question ("이렇게 이해했어요: 삼성전자 · 영업이익 · 2025년"): a misread
// company, item or period is plain to see, and that part is what the user changes.
function interpretationLine(read) {
    const companies = [...(read.companies || [])];
    if (read.more_companies) companies.push(t('result.more-companies', { n: read.more_companies }));
    const parts = [companies.join(', '), ...(read.groups || []), ...(read.items || []), ...(read.periods || [])]
        .filter(Boolean);
    const line = el('p', 'result-read');
    line.appendChild(el('span', 'result-read-label', t('result.read')));
    line.appendChild(el('span', null, parts.join(' · ')));
    if (!read.basis?.length) return line;
    // The knowledge graph's reasons (server pipeline/basis.py): which category a company set was
    // drawn from ("현대자동차 경쟁사 = 완성차 (분류 규칙 + 부문 매출 84%)"), a ratio's formula, an
    // industry's own definition of a line (US banks' revenue).
    const box = el('div', 'flex flex-col gap-1');
    box.appendChild(line);
    read.basis.forEach(text => {
        const row = el('p', 'result-basis');
        row.appendChild(el('span', 'result-read-label', t('result.basis')));
        row.appendChild(el('span', null, text));
        box.appendChild(row);
    });
    return box;
}

// A few sentences above the table (server pipeline/result_summary.py): a larger table's count comes
// with the answer; a small table's is made after it ({pending}) - the table is shown meanwhile under
// a skeleton of the text, and the line goes away when there is none (the summary didn't pass the server's checks, or failed).
function summaryLine(summary, loadSummary) {
    if (summary?.text) return summaryText(el('p', 'result-summary'), summary.text);
    if (!summary?.pending || !loadSummary) return null;
    const line = el('p', 'result-summary is-loading');
    line.appendChild(el('span', 'sr-only', t('result.summary-loading')));
    for (let i = 0; i < 3; i++) line.appendChild(el('span', 'skeleton-line'));
    loadSummary()
        .then(made => {
            if (!made?.text) return collapseSummary(line);
            const from = line.offsetHeight;
            summaryText(line, made.text);
            line.classList.remove('is-loading');
            animateSummary(line, [{ height: `${from}px`, opacity: 0 }, { height: `${line.offsetHeight}px`, opacity: 1 }]);
        })
        .catch(() => collapseSummary(line));
    return line;
}

// The skeleton's height is a guess: the table below slides to the real one instead of jumping
function animateSummary(line, frames) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
    return line.animate(frames.map(frame => ({ ...frame, overflow: 'hidden' })), { duration: 250, easing: 'ease-out' });
}

function collapseSummary(line) {
    const gap = line.parentElement ? parseFloat(getComputedStyle(line.parentElement).rowGap) || 0 : 0;
    const animation = animateSummary(line, [
        { height: `${line.offsetHeight}px`, marginBottom: '0px', opacity: 1 },
        { height: '0px', marginBottom: `${-gap}px`, opacity: 0 },
    ]);
    if (animation) animation.onfinish = () => line.remove();
    else line.remove();
}

// The figures in a summary, made bold: an amount, ratio or multiple with its unit ("1조 2,345억원", "+12.3%",
// "15.2배", "$1.2 billion") - not a point in time ("2024년", "3분기", "FY2024"), nor a bare year.
const SUMMARY_NUM = String.raw`[+\-−]?[$₩¥€]?\d+(?:,\d{3})*(?:\.\d+)?`;
const SUMMARY_UNIT = String.raw`(?:%p|%|배|倍|조|兆|억|億|만|万|천|千|원|円|달러|ドル|엔|위|位|개|곳|社|주|株|x\b|times\b|trillion\b|billion\b|million\b|bn\b|tn\b|[KMB]\b|pp\b)`;
const SUMMARY_FIGURE = new RegExp(
    String.raw`(?<![\w.])${SUMMARY_NUM}(?:\s?${SUMMARY_UNIT})*(?:\s?${SUMMARY_NUM}(?:\s?${SUMMARY_UNIT})+)*(?!\s?(?:년|年|월|月|일|日|분기|四半期|[QH]\b|[\d.]))`, 'g');

function summaryText(node, text) {
    const parts = [];
    let last = 0;
    for (const m of text.matchAll(SUMMARY_FIGURE)) {
        if (/^(?:19|20)\d\d$/.test(m[0])) continue; // a bare year
        if (m.index > last) parts.push(text.slice(last, m.index));
        parts.push(el('strong', null, m[0]));
        last = m.index + m[0].length;
    }
    parts.push(text.slice(last));
    node.replaceChildren(...parts);
    return node;
}

// An ask-back ("디와이키" could be 디와이씨 or 디와이): requests are one-shot, so each option is
// the whole question rewritten - picking one sends it as a new question, like typing it.
function clarificationOptions(clarification) {
    const box = el('div', 'clarify-options');
    clarification.options.forEach(option => {
        const btn = el('button', 'clarify-option', option.label);
        btn.type = 'button';
        btn.title = option.question;
        btn.addEventListener('click', () => {
            if (busy) return;
            queryInput.value = option.question;
            questionSource = 'suggestion';
            autoResize();
            queryForm.requestSubmit();
            resultsEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        box.appendChild(btn);
    });
    return box;
}

const cellFormat = createFormatter(lang, locale);

// ---------- currency toggle (result tables with amounts) ----------

const CURRENCY_KEY = 'ollarai-beta-currency';
const CURRENCY_EVENT = 'ollarai-currency';

function selectedCurrency() {
    const stored = storageGet(CURRENCY_KEY);
    if (VIEW_CURRENCIES.includes(stored)) return stored;
    return lang === 'ko' ? 'KRW' : 'USD';
}

// One choice for every table on the page
function currencyToggle(current) {
    const group = el('div', 'tier-toggle currency-toggle');
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', t('result.currency'));
    VIEW_CURRENCIES.forEach(c => {
        const btn = el('button', null, c);
        btn.type = 'button';
        btn.setAttribute('role', 'radio');
        btn.dataset.currency = c;
        btn.addEventListener('click', () => {
            storageSet(CURRENCY_KEY, c);
            document.dispatchEvent(new CustomEvent(CURRENCY_EVENT, { detail: c }));
        });
        group.appendChild(btn);
    });
    const mark = (view) => group.querySelectorAll('button').forEach(btn =>
        btn.setAttribute('aria-checked', String(btn.dataset.currency === view)));
    mark(current);
    return { el: group, mark };
}

const UNCONVERTED_TITLE = {
    MIXED: t('result.unconverted.mixed'),
    null: t('result.unconverted.unknown'),
};

// Currency of an amount cell outside the toggle: won when the server converted it, else the row's own
function amountCurrency(money, column, rowIndex) {
    const col = money?.columns?.[column];
    if (!col) return money?.row_currency?.[rowIndex] ?? null; // per-share prices of the same rows
    return col.converted ? 'KRW' : (money.row_currency?.[rowIndex] ?? null);
}

// Shown cells of `result` in `view`, one per shown column (shownColumns): { value, text, numeric, title?, currency? };
// currency is set on toggled amount cells, and differs from `view` when the amount couldn't be converted.
function viewCells(result, view, cols) {
    const companies = result.display?.companies;
    return result.rows.map((row, i) => cols.map(col => {
        if (col.format === 'chart') return { value: null, text: '', numeric: false };  // drawn by chartTd
        const value = row[col.index];
        if (col.format === 'period') return { value, end: row[col.end], text: cellFormat.period(value, row[col.end]), numeric: false };
        if (col.format === 'country') {
            const country = companies?.[value]?.country ?? null;
            const known = country === 'KR' || country === 'US';
            return { value: country, text: known ? t(`result.country.${country}`) : country ?? '—', numeric: false };
        }
        const cell = view ? moneyCell(value, col.name, i, result.money, view) : null;
        if (!cell) return { value, ...cellFormat.cell(value, col, amountCurrency(result.money, col.name, i), companies) };
        const shown = cell.currency === view ? Math.round(cell.value) : cell.value;
        return { value: shown, ...cellFormat.cell(shown, col, cell.currency, companies), currency: cell.currency };
    }));
}

// display.transpose (a few rows of many figures, read down): the columns heading each original row,
// and the figure columns that become rows. null: shown as is.
function turnedColumns(result, cols) {
    const header = result.display?.transpose?.header;
    if (!header) return null;
    const heads = new Set(header);
    return { header: cols.filter(col => heads.has(col.index)), figures: cols.filter(col => !heads.has(col.index)) };
}

// One original row's column title: its header cells' text ("2025.01 ~ 2025.12 · 연간 · 연결")
const turnedTitle = (row, cols, header) => header.map(col => row[cols.indexOf(col)].text).filter(Boolean).join(' · ');

// ---------- rows ----------

// Tables open with this many rows; "more" shows the rest of what /query sent (SQL_EXEC_MAX_ROWS), and past
// that, after a warning, every row comes from GET /history/{id}/rows - every account (all free since 2026-12-20).
const PAGE_ROWS = 100;

// Share prices (ResultTable.price): where they come from and that they are approximate, under the table
function priceNote(price) {
    const note = el('div', 'px-4 py-3 border-t border-white/5 text-xs text-slate-500 space-y-1');
    (price.attribution || []).forEach(line => note.appendChild(el('p', null, line)));
    const notice = price.notice?.[lang] ?? price.notice?.en;
    if (notice) note.appendChild(el('p', null, notice));
    return note;
}

// The filings the figures were read from (ResultTable.sources), listed when opened - so a table
// whose rows grew (load all) lists theirs too
const SOURCES_LISTED = 30;

function sourcesNote(result) {
    const box = el('details', 'result-sources');
    const summary = el('summary', null);
    const label = () => summary.replaceChildren(el('i', 'fas fa-file-lines'),
        el('span', null, t('result.sources', { n: tableFilings(result.sources, result.rows.length).length })));
    label();
    const body = el('div', 'result-sources-body');
    box.append(summary, body);
    box.addEventListener('toggle', () => {
        if (!box.open) return;
        label();
        const filings = tableFilings(result.sources, result.rows.length);
        const list = el('ul');
        filings.slice(0, SOURCES_LISTED).forEach(({ filing, roles, sections, topics }) => {
            const li = el('li');
            const a = el('a', null, filingLabel(filing, lang));
            a.href = filing.url;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            li.append(el('span', 'result-sources-system', systemName(filing)), a);
            // the statements' own pages in the filing, each once (an older DART report has one page for all)
            const pages = new Map();
            STATEMENTS.filter(st => sections.has(st)).forEach(st => {
                const { url } = sections.get(st);
                if (!pages.has(url)) pages.set(url, []);
                pages.get(url).push(t(`result.sources.statement.${st}`));
            });
            if (pages.size) {
                const links = el('span', 'result-sources-statements');
                [...pages].forEach(([url, names], k) => {
                    if (k) links.appendChild(document.createTextNode(' · '));
                    const page = el('a', null, names.join('·'));
                    page.href = url;
                    page.target = '_blank';
                    page.rel = 'noopener noreferrer';
                    links.appendChild(page);
                });
                li.appendChild(links);
            }
            // what else the rows read from it (R&D, sales by segment, the shareholder list): no page of its own
            const read = TOPICS.filter(tp => topics.has(tp)).map(tp => t(`result.sources.topic.${tp}`));
            if (read.length) li.appendChild(el('span', 'result-sources-statements', read.join(' · ')));
            const kinds = [...roles].map(role => t(`result.sources.role.${role}`)).join(' · ');
            if (kinds) li.appendChild(el('span', 'result-sources-role', kinds));
            list.appendChild(li);
        });
        const children = [list];
        if (filings.length > SOURCES_LISTED) {
            children.push(el('p', null, t('result.sources.more', { n: filings.length - SOURCES_LISTED })));
        }
        children.push(el('p', 'result-sources-hint', t('result.sources.hint')));
        body.replaceChildren(...children);
    });
    return box;
}

// loadAll: fetches every row of a truncated table (paid accounts), or null; loadChart(key): a row's
// chart-pattern chart (GET /history/{id}/chart), or null
function renderTable(result, loadAll, loadChart) {
    const card = renderTableCard(result, loadAll, loadChart);
    if (result.price && result.rows.length) card.appendChild(priceNote(result.price));
    if (result.sources && tableFilings(result.sources, result.rows.length).length) card.appendChild(sourcesNote(result));
    return card;
}

// A daily price series' whole range as one chart above its table (server pattern_charts.series_keys:
// result.charts.series = [{key, company, label?}], a tab per company - or market, named by its label) - in place of a chart per row of the series
function seriesChart(result, loadChart) {
    const series = (loadChart && result.charts?.series) || [];
    if (!series.length) return null;
    const card = el('div', 'result-table-card result-series-chart');
    const box = el('div', 'pattern-chart');
    const cache = new Map();
    let dispose = null;
    async function show(key) {
        dispose?.();
        dispose = null;
        box.replaceChildren(el('p', 'pattern-chart-note', t('result.chart.loading')));
        try {
            if (!cache.has(key)) cache.set(key, await loadChart(key));
            dispose = await renderPatternChart(box, cache.get(key));
        } catch (error) {
            if (handleAuthError(error)) return;
            console.error(error);
            cache.delete(key);
            box.replaceChildren(el('p', 'pattern-chart-note', t('result.chart.failed')));
        }
    }
    if (series.length > 1) {
        const names = result.display?.companies || {};
        const tabs = el('div', 'pattern-chart-tabs');
        series.forEach((s, i) => {
            const name = s.label?.[lang] ?? names[s.company]?.[lang] ?? names[s.company]?.en ?? s.company ?? String(i + 1);
            const tab = el('button', i ? '' : 'is-active', name);
            tab.type = 'button';
            tab.addEventListener('click', () => {
                tabs.querySelectorAll('button').forEach(b => b.classList.toggle('is-active', b === tab));
                show(s.key);
            });
            tabs.appendChild(tab);
        });
        card.appendChild(tabs);
    }
    card.appendChild(box);
    show(series[0].key);
    return card;
}

// A chart-pattern row's chart button: opens the newest event's chart in a row below (one more click closes
// it); a row of several events gets a switch between them. Charts are fetched once and kept.
function chartTd(keys, tr, loadChart) {
    const td = el('td', 'result-chart-cell');
    if (!keys.length) return td;
    const btn = el('button', 'result-chart-btn');
    btn.type = 'button';
    btn.appendChild(el('i', 'fas fa-chart-line'));
    btn.title = t('result.chart.open');
    btn.setAttribute('aria-label', t('result.chart.open'));
    btn.setAttribute('aria-expanded', 'false');
    td.appendChild(btn);
    const cache = new Map();
    let panel = null;
    let dispose = null;
    async function show(box, key) {
        dispose?.();
        dispose = null;
        box.replaceChildren(el('p', 'pattern-chart-note', t('result.chart.loading')));
        try {
            if (!cache.has(key)) cache.set(key, await loadChart(key));
            dispose = await renderPatternChart(box, cache.get(key));
        } catch (error) {
            if (handleAuthError(error)) return;
            console.error(error);
            cache.delete(key);
            box.replaceChildren(el('p', 'pattern-chart-note', t('result.chart.failed')));
        }
    }
    btn.addEventListener('click', () => {
        if (panel) {
            dispose?.();
            dispose = null;
            panel.remove();
            panel = null;
            btn.setAttribute('aria-expanded', 'false');
            return;
        }
        panel = el('tr', 'result-chart-row');
        const cell = el('td');
        cell.colSpan = tr.children.length;
        const box = el('div', 'pattern-chart');
        if (keys.length > 1) {      // newest first: "2026.11.02 · 2026.10.29"
            const tabs = el('div', 'pattern-chart-tabs');
            keys.forEach((key, i) => {
                const tab = el('button', i ? '' : 'is-active', key.slice(0, 10).replaceAll('-', '.'));
                tab.type = 'button';
                tab.addEventListener('click', () => {
                    tabs.querySelectorAll('button').forEach(b => b.classList.toggle('is-active', b === tab));
                    show(box, key);
                });
                tabs.appendChild(tab);
            });
            cell.appendChild(tabs);
        }
        cell.appendChild(box);
        panel.appendChild(cell);
        tr.after(panel);
        btn.setAttribute('aria-expanded', 'true');
        show(box, keys[0]);
    });
    return td;
}

// The last cell of a row: a link to the row's own filing - the statement's page in it when known -,
// every filing it was read from in the title
function sourceTd(result, i) {
    const td = el('td', 'result-source-cell');
    const refs = rowFilings(result.sources, i);
    if (!refs.length) return td;
    const filings = refs.map(ref => result.sources.filings[ref.filing]);
    const a = el('a', null);
    a.appendChild(el('i', 'fas fa-file-lines'));
    a.href = refLink(result.sources, refs[0]).url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    const named = (j) => {
        const { statement } = refLink(result.sources, refs[j]);
        const topic = statement ? null : refTopic(refs[j]);
        return statement ? `${filingLabel(filings[j], lang)} · ${t(`result.sources.statement.${statement}`)}`
            : topic ? `${filingLabel(filings[j], lang)} · ${t(`result.sources.topic.${topic}`)}`
            : filingLabel(filings[j], lang);
    };
    const lines = refs.map((ref, j) => `${named(j)} (${t(`result.sources.role.${ref.role}`)})`);
    a.title = [t('result.sources.open'), ...new Set(lines)].join('\n');
    a.setAttribute('aria-label', `${t('result.sources.open')}: ${named(0)}`);
    td.appendChild(a);
    return td;
}

function renderTableCard(result, loadAll, loadChart) {
    const card = el('div', 'result-table-card');
    const toggleable = hasToggle(result);
    // A question that asked its amounts in a currency ("억 달러로") opens in it (ResultTable.money.currency_asked);
    // the viewer's own choice is kept for the other tables, and the toggle still switches every table.
    const asked = VIEW_CURRENCIES.includes(result.money?.currency_asked) ? result.money.currency_asked : null;
    let view = toggleable ? (asked || selectedCurrency()) : null;
    let shown = Math.min(result.rows.length, PAGE_ROWS);

    const toolbar = el('div', 'flex items-center justify-between gap-3 px-4 py-3 border-b border-white/5 text-xs text-slate-400');
    const rowCount = el('span', 'tabular-nums');
    const totals = () => ({ n: result.rows.length.toLocaleString(locale), total: result.total_rows?.toLocaleString(locale) });
    const countRows = () => {
        const n = result.rows.length;
        if (!result.truncated || !result.total_rows) {
            rowCount.textContent = t(result.truncated ? 'result.rows.top' : 'result.rows', { n });
            return;
        }
        // A company may have a row per year: how many companies is said apart from the rows
        const companies = result.total_companies > 1
            ? `${t('result.total-companies', { n: result.total_companies.toLocaleString(locale) })} · ` : '';
        rowCount.textContent = companies + t('result.rows.of', totals());
    };
    countRows();
    toolbar.appendChild(rowCount);
    const actions = el('div', 'flex items-center gap-4');
    let toggle = null;
    if (toggleable) {
        toggle = currencyToggle(view);
        actions.appendChild(toggle.el);
    }
    // The CSV holds the rows /query sent.
    // Share-price results (ResultTable.price): no CSV / copy-all - figures are not handed out in bulk
    if (!result.price?.restricted) {
        const copyBtn = el('button', 'hover:text-white transition', t('result.csv'));
        copyBtn.type = 'button';
        copyBtn.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(toCsv(result, view, cols, turned ? null : rowOrder(viewCells(result, view, cols))));
                copyBtn.textContent = t('result.copied');
            } catch {
                copyBtn.textContent = t('result.copy-failed');
            }
            setTimeout(() => { copyBtn.textContent = t('result.csv'); }, 1500);
        });
        actions.appendChild(copyBtn);
    }
    toolbar.appendChild(actions);
    card.appendChild(toolbar);

    if (!result.rows.length) {
        card.appendChild(el('p', 'px-4 py-8 text-center text-slate-500 text-sm', t('result.empty')));
        return card;
    }

    // The viewer's order: said above the table, with a way back
    const orderBar = el('div', 'result-order hidden');
    orderBar.setAttribute('role', 'status');
    card.appendChild(orderBar);

    const scroller = el('div', 'result-table-scroll');
    lockScrollAxis(scroller);
    const table = el('table', 'result-table');
    scroller.appendChild(table);
    card.appendChild(scroller);

    let cols = shownColumns(result, lang);
    const turned = turnedColumns(result, cols);
    let keys = null;    // the columns' order (colKey), once one was moved
    let sort = null;    // { key, descending }
    let moving = null;  // the column picked to move (colKey): the next header tapped is its place
    const arrangeCols = () => {
        cols = withCountry(shownColumns(result, lang), result, t('result.country'));
        if (loadChart && result.charts?.rows?.some(row => row.length)) cols = withChart(cols, t('result.chart.column'));
        cols = arrange(cols, keys);
    };
    if (!turned) arrangeCols();
    if (turned) {
        table.classList.add('is-turned');
        rowCount.textContent = t('result.rows', { n: turned.figures.length });
    }
    // Align a column right when all its non-null values are numbers
    const numericColumns = () => cols.map(col => col.format !== 'period' && result.rows.some(r => r[col.index] !== null)
        && result.rows.every(r => r[col.index] === null || typeof r[col.index] === 'number'));
    let numericCols = numericColumns();

    // A cell, greyed with the reason when its amount is left in its own currency
    function cellTd(cell, numeric) {
        const td = el('td', numeric ? 'is-num' : '', cell.text);
        if (cell.title) td.title = cell.title;
        if (cell.exact) {  // 1,661억원 <-> 166,123,456,789원 on a click (or Enter / Space)
            td.classList.add('is-expandable');
            td.tabIndex = 0;
            td.title = t('result.exact');
            td.setAttribute('aria-pressed', 'false');
            const flip = () => {
                const open = td.getAttribute('aria-pressed') !== 'true';
                td.textContent = open ? cell.exact : cell.text;
                td.setAttribute('aria-pressed', String(open));
            };
            td.addEventListener('click', () => {
                if (String(window.getSelection?.() ?? '')) return;  // selecting the figure to copy it, not flipping it
                flip();
            });
            td.addEventListener('keydown', (e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                flip();
            });
        }
        if (cell.flag) {  // companies of more than one country: each one's flag (the CSV keeps the name alone)
            const flag = el('span', 'flag', cell.flag);
            flag.title = cell.flagTitle;
            flag.setAttribute('aria-label', cell.flagTitle);
            td.prepend(flag);
        }
        if (cell.currency !== undefined && cell.currency !== view) {
            td.classList.add('is-unconverted');
            td.title = UNCONVERTED_TITLE[cell.currency] ?? t('result.unconverted.no-rate', { currency: cell.currency });
        }
        return td;
    }

    // Turned: one column per original row, one row per figure, labelled
    function drawTurned() {
        const cells = viewCells(result, view, cols);
        const headRow = el('tr');
        headRow.appendChild(el('th', null, t('result.item')));
        cells.forEach(row => headRow.appendChild(el('th', 'is-num', turnedTitle(row, cols, turned.header))));
        const thead = el('thead');
        thead.appendChild(headRow);
        const tbody = el('tbody');
        turned.figures.forEach(col => {
            const j = cols.indexOf(col);
            const tr = el('tr');
            const th = el('th', null, col.label);
            th.scope = 'row';
            if (col.label !== col.name) th.title = col.name;
            tr.appendChild(th);
            cells.forEach(row => tr.appendChild(cellTd(row[j], numericCols[j])));
            tbody.appendChild(tr);
        });
        table.replaceChildren(thead, tbody);
    }

    function rowOrder(cells) {
        const j = sort ? cols.findIndex(col => colKey(col) === sort.key) : -1;
        return j < 0 ? cells.map((_, i) => i) : sortedRows(cells, cols[j], j, sort.descending, locale);
    }

    function drawOrderBar() {
        const partial = sort && (result.truncated || result.locked_rows > 0);
        orderBar.classList.toggle('hidden', !sort && !keys && !moving);
        const label = moving && cols.find(col => colKey(col) === moving)?.label;
        const text = moving ? t('result.move.pick', { column: label })
            : partial ? t('result.sort.partial', { n: result.rows.length.toLocaleString(locale) }) : '';
        const btn = el('button', null, t(moving ? 'result.move.cancel' : 'result.order.reset'));
        btn.type = 'button';
        btn.addEventListener('click', () => {
            if (!moving) {
                keys = null;
                sort = null;
                arrangeCols();
                numericCols = numericColumns();
            }
            moving = null;
            draw();
        });
        orderBar.replaceChildren(el('span', null, text), btn);
    }

    function reorder(from, to) {
        keys = moved(cols.map(colKey), from, to);
        arrangeCols();
        numericCols = numericColumns();
    }

    const drag = columnDrag({
        table,
        scroller,
        count: () => cols.length,
        pinned: (from, to) => to === 0 && cols[from].format === 'chart',
        onDrop: (from, to) => reorder(colKey(cols[from]), colKey(cols[to])),
        onLanded: () => draw(),
    });

    function moveTo(from, to) {
        moving = null;
        if (from !== to) reorder(from, to);
        draw(`[data-move="${from}"]`);
    }

    // none -> largest first (words: A to Z first) -> the other way -> none
    function sortBy(key, numeric) {
        if (sort?.key !== key) sort = { key, descending: numeric };
        else sort = sort.descending === numeric ? { key, descending: !numeric } : null;
        draw(`[data-sort="${key}"]`);
    }

    // A column's header: its name sorts; held or dragged, the column moves (columnDrag). The grip tapped (or Enter on it)
    // picks the column, then the header tapped is the place it takes
    function headTh(col, numeric) {
        const key = colKey(col);
        const th = el('th', col.format === 'chart' ? 'result-chart-cell' : numeric ? 'is-num' : '');
        th.dataset.col = key;
        const sorted = sort?.key === key;
        if (sorted) th.setAttribute('aria-sort', sort.descending ? 'descending' : 'ascending');
        const inner = el('div', 'result-head');
        if (result.rows.length > 1 && col.format !== 'chart') {
            const btn = el('button', `result-sort${sorted ? ' is-on' : ''}`);
            btn.type = 'button';
            btn.dataset.sort = key;
            btn.title = t('result.sort', { column: col.label });
            const icon = el('i', `fas ${sorted ? (sort.descending ? 'fa-sort-down' : 'fa-sort-up') : 'fa-sort'}`);
            icon.setAttribute('aria-hidden', 'true');
            btn.append(el('span', null, col.label), icon);
            btn.addEventListener('click', () => { if (!moving) sortBy(key, numeric); });
            inner.appendChild(btn);
        } else {
            inner.appendChild(el('span', null, col.label));
        }
        if (cols.length > 1) {
            inner.appendChild(moveGrip(col, key));
            th.classList.add('is-movable');
            if (!moving) drag.watch(th);
        }
        th.appendChild(inner);
        if (moving) {
            th.classList.add(moving === key ? 'is-moving' : 'is-target');
            th.addEventListener('click', () => moveTo(moving, key));
        }
        return th;
    }

    function moveGrip(col, key) {
        const grip = el('button', 'result-move');
        grip.type = 'button';
        grip.dataset.move = key;
        grip.title = t('result.move', { column: col.label });
        grip.setAttribute('aria-label', grip.title);
        grip.appendChild(el('i', 'fas fa-grip-vertical'));
        grip.addEventListener('click', () => {
            if (moving) return;  // picked already: the header's own click is the place
            moving = key;
            draw(`[data-move="${key}"]`);
        });
        return grip;
    }

    table.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || !moving) return;
        const key = moving;
        moving = null;
        draw(`[data-move="${key}"]`);
    });

    // focus: the header button pressed, drawn anew - a keyboard stays on it
    function draw(focus = null) {
        if (turned) return drawTurned();
        drag.end();     // drawn anew under the hand (currency switched, rows loaded)
        table.classList.toggle('has-chart-first', cols[0]?.format === 'chart');
        drawOrderBar();
        const thead = el('thead');
        const headRow = el('tr');
        cols.forEach((col, i) => {
            const th = headTh(col, numericCols[i]);
            if (col.name && col.label !== col.name && col.format !== 'period') th.title = col.name;
            headRow.appendChild(th);
        });
        const linked = Boolean(result.sources);
        if (linked) {
            const th = el('th', 'result-source-cell');
            th.setAttribute('aria-label', t('result.sources.column'));
            headRow.appendChild(th);
        }
        thead.appendChild(headRow);

        const tbody = el('tbody');
        const cells = viewCells(result, view, cols);
        rowOrder(cells).slice(0, shown).forEach(r => {
            const row = cells[r];
            const tr = el('tr');
            row.forEach((cell, i) => tr.appendChild(cols[i].format === 'chart'
                ? chartTd(result.charts.rows[r] || [], tr, loadChart) : cellTd(cell, numericCols[i])));
            if (linked) tr.appendChild(sourceTd(result, r));
            tbody.appendChild(tr);
        });
        table.replaceChildren(thead, tbody);
        if (focus) table.querySelector(focus)?.focus({ preventScroll: true });
    }
    draw();

    if (toggleable) {
        document.addEventListener(CURRENCY_EVENT, (e) => {
            view = e.detail;
            toggle.mark(view);
            draw();
        });
    }

    // 100 rows -> the rest /query sent -> (warned) every row
    const footer = el('div');
    card.appendChild(footer);

    async function showAll(btn, hint) {
        btn.disabled = true;
        btn.textContent = t('result.load-all.loading');
        try {
            const full = await loadAll();
            Object.assign(result, { rows: full.rows, truncated: full.truncated, money: full.money,
                total_rows: full.total_rows ?? null, total_companies: full.total_companies ?? null,
                sources: full.sources, charts: full.charts, display: full.display ?? result.display });
            loadAll = null; // still truncated only under SQL_FULL_MAX_ROWS - nothing more to load
            if (!turned) arrangeCols();
            numericCols = numericColumns();
            shown = result.rows.length;
            countRows();
            draw();
            renderFooter();
        } catch (error) {
            if (handleAuthError(error)) return;
            console.error(error);
            hint.textContent = t('result.load-all.failed');
            btn.disabled = false;
            btn.textContent = t('app.retry');
        }
    }

    function renderFooter() {
        footer.replaceChildren();
        if (result.rows.length > shown) {
            const moreBtn = el('button', 'result-more', t('result.more', { n: result.rows.length - shown }));
            moreBtn.type = 'button';
            moreBtn.addEventListener('click', () => {
                shown = result.rows.length;
                draw();
                renderFooter();
            });
            footer.appendChild(moreBtn);
        } else if (result.truncated && loadAll) {
            const box = el('div', 'result-load-all');
            const hint = el('p', null, t(result.total_rows ? 'result.load-all.hint.of' : 'result.load-all.hint', totals()));
            const btn = el('button', 'result-load-all-btn', t('result.load-all'));
            btn.type = 'button';
            btn.addEventListener('click', () => showAll(btn, hint));
            box.append(hint, btn);
            footer.appendChild(box);
        } else if (result.truncated) {
            footer.appendChild(el('p', 'px-4 py-3 border-t border-white/5 text-xs text-slate-500',
                t(result.total_rows ? 'result.truncated.of' : 'result.truncated', totals())));
        }
    }
    renderFooter();
    return card;
}

// The table as shown - the viewer's order, labels, company names, periods - with whole numbers: amounts in the selected currency
function toCsv(result, view, shownCols, order = null) {
    const cols = shownCols.filter(col => col.format !== 'chart');
    const esc = (v) => {
        const s = v === null || v === undefined ? '' : String(v);
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const label = (col) => (view && result.money?.columns?.[col.name] ? `${col.label} (${view})` : col.label);
    const all = viewCells(result, view, cols);
    const cells = order ? order.map(i => all[i]) : all;
    const rows = cells.map(row => row.map(cell => {
        if (cell.value === null || cell.value === undefined) return '';
        if (typeof cell.value !== 'number') return cell.text;
        return cell.currency !== undefined && cell.currency !== view && cell.currency ? `${cell.value} ${cell.currency}` : cell.value;
    }));
    const turned = turnedColumns(result, cols);
    const table = turned  // as shown: one line per figure, one column per original row
        ? [[t('result.item'), ...cells.map(row => turnedTitle(row, cols, turned.header))],
            ...turned.figures.map(col => [label(col), ...rows.map(row => row[cols.indexOf(col)])])]
        : [cols.map(label), ...rows];
    return table.map(r => r.map(esc).join(',')).join('\n');
}

init();
