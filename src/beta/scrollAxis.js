// A finger scrolls a result table one way at a time: across or down, whichever it set out in, until it has come to rest.
const DECIDE = 5;       // px moved before the way is known - under the browsers' own slop, so before it scrolls
const REST_MS = 200;

// iOS (every browser there is WebKit; only it knows this property) sends a table back to its start on the axis whose
// overflow is hidden, so the way is kept differently there (scrollAcross)
const IOS = CSS.supports('-webkit-touch-callout', 'none');

export function lockScrollAxis(scroller) {
    if (IOS) return scrollAcross(scroller);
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

const GLIDE = 0.998;    // speed kept per ms after the finger, as iOS does
const SLOWEST = 0.02;   // px per ms: at rest
const RECENT_MS = 100;  // the finger's last moves that give the glide its speed

// iOS: down is the browser's own scrolling, held to that way by touch-action; across is scrolled here
function scrollAcross(scroller) {
    scroller.style.touchAction = 'pan-y pinch-zoom';
    let from = null;    // the finger, its way not known yet
    let across = null;  // { x, left, moves }: scrolling across
    let frame = 0;      // gliding on
    let caught = false; // this touch stopped a glide: not a tap on what is under it

    const stop = () => {
        cancelAnimationFrame(frame);
        frame = 0;
    };

    function glide(speed) {
        let left = scroller.scrollLeft;
        let last = performance.now();
        const step = (now) => {
            const ms = Math.max(0, now - last);
            last = now;
            left += speed * ms;
            speed *= GLIDE ** ms;
            scroller.scrollLeft = left;
            const end = scroller.scrollWidth - scroller.clientWidth;
            frame = Math.abs(speed) < SLOWEST || left <= 0 || left >= end ? 0 : requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
    }

    scroller.addEventListener('touchstart', (e) => {
        caught = frame !== 0;
        stop();
        across = null;
        // the grip moves its column (columnDrag)
        from = e.touches.length === 1 && !e.target.closest('.result-move')
            ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    }, { passive: true });
    scroller.addEventListener('touchmove', (e) => {
        if (e.defaultPrevented || e.touches.length > 1) {   // a column in hand, or a pinch
            from = null;
            across = null;
            return;
        }
        const { clientX: x, clientY: y } = e.touches[0];
        if (from) {     // at the first move: let through, it would start the browser's own scrolling
            const dx = Math.abs(x - from.x);
            const dy = Math.abs(y - from.y);
            if (!dx && !dy) return;
            if (dx > dy) across = { x, left: scroller.scrollLeft, moves: [] };
            from = null;
        }
        if (!across) return;
        if (e.cancelable) e.preventDefault();
        scroller.scrollLeft = across.left + across.x - x;
        across.moves.push({ x, at: e.timeStamp });
        while (e.timeStamp - across.moves[0].at > RECENT_MS) across.moves.shift();
    }, { passive: false });
    scroller.addEventListener('touchend', (e) => {
        if (caught && !across && e.cancelable) e.preventDefault();
        const moves = across?.moves ?? [];
        from = null;
        across = null;
        if (moves.length < 2 || e.timeStamp - moves.at(-1).at > RECENT_MS) return;    // held still before letting go
        const [first, last] = [moves[0], moves.at(-1)];
        const speed = (first.x - last.x) / Math.max(1, last.at - first.at);
        if (Math.abs(speed) >= SLOWEST) glide(speed);
    }, { passive: false });
    scroller.addEventListener('touchcancel', () => {
        from = null;
        across = null;
    });
}
