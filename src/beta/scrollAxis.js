// A finger scrolls a result table one way at a time: across or down, whichever it set out in, until it has come to rest.
const DECIDE = 5;       // px moved before the way is known - under the browsers' own slop, so before it scrolls
const REST_MS = 200;

// iOS (every browser there is WebKit; only it knows this property) sends a table back to its start on the axis whose
// overflow is hidden. Its own scrolling keeps to one way for a swipe that sets out straight, so it is left to that.
const IOS = CSS.supports('-webkit-touch-callout', 'none');

export function lockScrollAxis(scroller) {
    if (IOS) return;
    let from = null;
    let timer = 0;
    const free = () => {
        clearTimeout(timer);
        scroller.style.overflowX = '';
        scroller.style.overflowY = '';
    };
    // once the glide after the finger is over
    const rest = () => {
        clearTimeout(timer);
        timer = setTimeout(free, REST_MS);
    };
    let touching = false;
    scroller.addEventListener('touchstart', (e) => {
        free();
        touching = true;
        from = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    }, { passive: true });
    scroller.addEventListener('touchmove', (e) => {
        if (!from) return;
        const dx = Math.abs(e.touches[0].clientX - from.x);
        const dy = Math.abs(e.touches[0].clientY - from.y);
        if (Math.max(dx, dy) < DECIDE) return;
        from = null;
        scroller.style[dx > dy ? 'overflowY' : 'overflowX'] = 'hidden';
    }, { passive: true });
    const lifted = (e) => {
        if (e.touches.length) return;
        touching = false;
        from = null;
        rest();
    };
    scroller.addEventListener('touchend', lifted);
    scroller.addEventListener('touchcancel', lifted);
    scroller.addEventListener('scroll', () => { if (!touching && timer) rest(); }, { passive: true });
}
