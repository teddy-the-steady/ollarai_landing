// A question that comes with the link (an ad's /app/?q=...&utm_campaign=...; the landing page sends /?q= on here):
// put in the box, never sent by itself. It waits in sessionStorage until it is asked, so signing in on the
// way (/login/, Google and back, in this tab) doesn't lose it.
const KEY = 'ollarai-link-question';
const NO_CAMPAIGN = 'link';

export function readLink(search, maxLength) {
    const params = new URLSearchParams(search);
    const question = (params.get('q') || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, maxLength);
    if (!question) return null;
    const campaign = params.get('utm_campaign') || '';
    // The API's rule for `campaign` (service_pipeline/server.py QueryRequest)
    return { question, campaign: /^[A-Za-z0-9_-]{1,64}$/.test(campaign) ? campaign : NO_CAMPAIGN };
}

// The link's question - from the address (then taken out of it), or the one still waiting in this tab.
export function takeLink(maxLength) {
    const link = readLink(window.location.search, maxLength);
    if (new URLSearchParams(window.location.search).has('q')) {
        const url = new URL(window.location.href);
        url.searchParams.delete('q');
        window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
    try {
        if (link) sessionStorage.setItem(KEY, JSON.stringify(link));
        return link ?? JSON.parse(sessionStorage.getItem(KEY));
    } catch {
        return link;  // storage blocked
    }
}

export function forgetLink() {
    try { sessionStorage.removeItem(KEY); } catch { /* storage blocked */ }
}
