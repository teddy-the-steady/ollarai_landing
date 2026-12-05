import { createClient } from '@supabase/supabase-js';

// Supabase URL / publishable (anon) key are public by design; they end up in the bundle.
// Set them in .env.local (see .env.example).
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const API_URL = (import.meta.env.VITE_API_URL || 'https://api-dev.ollarai.com').replace(/\/$/, '');

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    console.error('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set');
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true },
});

export const LOGIN_PATH = '/login/';
export const APP_PATH = '/app/';

// Guest mode: someone signed out may ask one question in Precise without signing in. The first
// question signs this browser in as an anonymous Supabase user (JWT is_anonymous = true), and the
// API holds the guest limits (one question per guest, per IP per day, every guest per day). Off
// until the API supports guests - an anonymous token would otherwise be taken for a free account.
export const GUEST_MODE = import.meta.env.VITE_GUEST_MODE === 'on';

// A signed-in member, not a guest's anonymous session
export const isMemberSession = (session) => !!session && !session.user?.is_anonymous;

// The anonymous session a guest's question is asked with, signing in as one on the first question
// (not on page load: a visitor who only looks around leaves no user behind).
export async function guestSession() {
    const { data: { session } } = await supabase.auth.getSession();
    if (session) return session;
    const { data, error } = await supabase.auth.signInAnonymously();
    if (error) throw new ApiError(error.status === 429 ? 429 : 0, { code: GUEST_BUSY });
    return data.session;
}

// This browser, for the guest limit: a random id kept across sign-ins and sign-outs, sent with an
// anonymous session's requests (X-Guest-Device). Signing in to any account and out again gives the
// browser a new anonymous user - without the id it had another question (the API's app DB
// migration 0018). GUEST_ASKED_KEY: the API has said this browser asked its question, so a later
// visit signed out opens the sign-in dialog without making another anonymous user.
const GUEST_DEVICE_KEY = 'ollarai-guest-device';
const GUEST_ASKED_KEY = 'ollarai-guest-asked';
let guestDeviceId = null;

function newDeviceId() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
}

export function guestDevice() {
    if (guestDeviceId) return guestDeviceId;
    try {
        guestDeviceId = localStorage.getItem(GUEST_DEVICE_KEY);
        if (!guestDeviceId) {
            guestDeviceId = newDeviceId();
            localStorage.setItem(GUEST_DEVICE_KEY, guestDeviceId);
        }
    } catch {
        guestDeviceId ??= newDeviceId();  // storage blocked: this page's id only
    }
    return guestDeviceId;
}

export function guestAsked() {
    try { return localStorage.getItem(GUEST_ASKED_KEY) === '1'; } catch { return false; }
}

export function markGuestAsked() {
    try { localStorage.setItem(GUEST_ASKED_KEY, '1'); } catch { /* storage blocked */ }
}

// 429 detail.code of a guest's /query: this guest has asked its question / too many guests right now
// (this IP's daily cap or every guest's daily cap).
export const GUEST_USED = 'guest_used';
export const GUEST_BUSY = 'guest_busy';

// Cloudflare Turnstile site key (optional): a guest's question then carries a token in
// X-Turnstile-Token, which the API checks with the secret key before running it.
const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY;
let turnstileLoad = null;

function loadTurnstile() {
    turnstileLoad ??= new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.onload = () => resolve(window.turnstile);
        script.onerror = () => { turnstileLoad = null; reject(new ApiError(0, 'network')); };
        document.head.appendChild(script);
    });
    return turnstileLoad;
}

// A fresh single-use token (null without a site key). The widget stays out of sight unless
// Cloudflare wants the visitor to tick the box, shown in `container` then.
export async function turnstileToken(container) {
    if (!TURNSTILE_SITE_KEY) return null;
    const turnstile = await loadTurnstile();
    return new Promise((resolve, reject) => {
        const box = document.createElement('div');
        container.appendChild(box);
        const done = (fn) => (value) => { turnstile.remove(id); box.remove(); fn(value); };
        const id = turnstile.render(box, {
            sitekey: TURNSTILE_SITE_KEY,
            appearance: 'interaction-only',
            callback: done(resolve),
            'error-callback': done(() => reject(new ApiError(0, 'network'))),
            'expired-callback': done(() => reject(new ApiError(0, 'network'))),
        });
    });
}

// 401 detail.code when a newer sign-in of the same account (on another device) pushed this
// session out - the API allows a few sign-ins at once (service_pipeline/auth.py MAX_ACTIVE_SESSIONS).
export const SESSION_REVOKED = 'session_revoked';
let sessionRevoked = false;

// The login page, saying why when this session was pushed out.
export const loginUrl = () => LOGIN_PATH + (sessionRevoked ? `?reason=${SESSION_REVOKED}` : '');

// The buyer's name and phone number the Korean pricing page keeps for the member's next checkout
// (src/pricing.js) - this browser only, never sent to us. Gone on sign-out.
export const BUYER_KEY = 'ollarai-buyer';

export function forgetBuyer() {
    try { localStorage.removeItem(BUYER_KEY); } catch { /* storage blocked */ }
}

// This browser's session only: a global sign-out would end the other device's session too.
async function leaveRevokedSession() {
    sessionRevoked = true;
    forgetBuyer();
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    window.location.replace(loginUrl());
}

export class ApiError extends Error {
    constructor(status, detail, requestId = null) {
        super(typeof detail === 'string' ? detail : detail?.message || `HTTP ${status}`);
        this.status = status;
        this.detail = detail;
        this.requestId = requestId ?? detail?.request_id ?? null;
    }
}

// Calls the pipeline API with the current session's access token (auth: false for the endpoints
// that need no sign-in, such as /examples - asked with no token by a guest who hasn't asked yet).
export async function api(path, { method = 'GET', body, headers, auth = true } = {}) {
    const { data: { session } } = await supabase.auth.getSession();
    if (auth && !session) throw new ApiError(401, 'Not signed in');

    let res;
    try {
        res = await fetch(API_URL + path, {
            method,
            headers: {
                ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}),
                ...(body ? { 'Content-Type': 'application/json' } : {}),
                ...(session?.user?.is_anonymous ? { 'X-Guest-Device': guestDevice() } : {}),
                ...headers,
            },
            body: body ? JSON.stringify(body) : undefined,
        });
    } catch (e) {
        throw new ApiError(0, 'network');
    }

    const data = await res.json().catch(() => null);
    if (res.status === 401 && data?.detail?.code === SESSION_REVOKED) await leaveRevokedSession();
    if (!res.ok) throw new ApiError(res.status, data?.detail ?? null, res.headers.get('X-Request-ID'));
    return data;
}

export async function signOut() {
    // Already signed out locally (pushed out): keep the reason on the way to the login page.
    forgetBuyer();
    if (sessionRevoked) return window.location.replace(loginUrl());
    await supabase.auth.signOut();
    window.location.href = LOGIN_PATH;
}
