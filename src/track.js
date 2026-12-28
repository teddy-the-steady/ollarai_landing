// Google Analytics events (the tag is in each page's <head>). Website statistics only, as the privacy policy
// says (제10조: no advertising cookies): never the question's text, an email or an account id.
export function track(name, params = {}) {
    try { window.gtag?.('event', name, params); } catch { /* blocked: nothing depends on it */ }
}

// Someone who has just become a member: Google confirms at once, an email sign-up when its link is followed.
const NEW_MEMBER_MS = 10 * 60 * 1000;
const SIGN_UP_KEY = 'ollarai-signup-counted';

export function isNewMember(user, now = Date.now()) {
    const confirmed = Date.parse(user?.email_confirmed_at || user?.confirmed_at || '');
    return !user?.is_anonymous && Math.abs(now - confirmed) < NEW_MEMBER_MS;
}

export function trackSignUp(user) {
    if (!isNewMember(user)) return;
    try {
        if (sessionStorage.getItem(SIGN_UP_KEY)) return;
        sessionStorage.setItem(SIGN_UP_KEY, '1');
    } catch { /* storage blocked */ }
    track('sign_up', { method: user.app_metadata?.provider || 'email' });
}

// The first payment: begin_checkout when it starts on the pricing page, purchase on /thanks/ - only when this tab
// started one, once (a reload of /thanks/ is no second payment).
const CHECKOUT_KEY = 'ollarai-checkout';

export function trackCheckout(domestic) {
    const order = domestic ? { currency: 'KRW', value: 9900 } : { currency: 'USD', value: 7.99 };
    try {
        sessionStorage.setItem(CHECKOUT_KEY, JSON.stringify({ ...order, transaction_id: crypto.randomUUID() }));
    } catch { /* storage blocked */ }
    track('begin_checkout', order);
}

export function trackPurchase() {
    let order = null;
    try {
        order = JSON.parse(sessionStorage.getItem(CHECKOUT_KEY));
        sessionStorage.removeItem(CHECKOUT_KEY);
    } catch { /* storage blocked */ }
    if (order) track('purchase', order);
}
