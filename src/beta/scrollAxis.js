// A finger scrolls a result table one way at a time: across or down, whichever it set out in, until it has come to rest.
const DECIDE = 5;       // px moved before the way is known - under the browsers' own slop, so before it scrolls
const REST_MS = 200;

// iOS (every browser there is WebKit; only it knows this property) sends a table back to its start on the axis whose
// overflow is hidden, so the way is kept differently there (scrollByHand)
const IOS = CSS.supports('-webkit-touch-callout', 'none');

export function lockScrollAxis(scroller) {
    if (IOS) return scrollByHand(scroller);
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

// iOS: both ways are scrolled here. Were one left to the browser, its glide would still be running under the next touch
// and the table would go both ways at once. Only past the table's top or bottom is the page the browser's to scroll.
function scrollByHand(scroller) {
    scroller.style.touchAction = 'pan-y pinch-zoom';
    let from = null;    // the finger, its way not known yet
    let held = null;    // { side, start, at, moves }: scrolling, side 'scrollLeft' or 'scrollTop'
    let frame = 0;      // gliding on
    let caught = false; // this touch stopped a glide: not a tap on what is under it

    const room = (side) => (side === 'scrollTop' ? scroller.scrollHeight - scroller.clientHeight
        : scroller.scrollWidth - scroller.clientWidth);
    // whether the table itself has rows left where the finger pulls (down: dy > 0, towards the top)
    const hasRows = (dy) => (dy > 0 ? scroller.scrollTop > 0 : dy < 0 && scroller.scrollTop < room('scrollTop') - 1);

    const stop = () => {
        cancelAnimationFrame(frame);
        frame = 0;
    };
    const drop = () => {
        from = null;
        held = null;
    };

    function glide(side, speed) {
        let at = scroller[side];
        let last = performance.now();
        const step = (now) => {
            const ms = Math.max(0, now - last);
            last = now;
            at += speed * ms;
            speed *= GLIDE ** ms;
            scroller[side] = at;
            frame = Math.abs(speed) < SLOWEST || at <= 0 || at >= room(side) ? 0 : requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
    }

    scroller.addEventListener('touchstart', (e) => {
        caught = frame !== 0;
        stop();
        drop();
        // the grip moves its column (columnDrag)
        if (e.touches.length === 1 && !e.target.closest('.result-move')) {
            from = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        }
    }, { passive: true });
    scroller.addEventListener('touchmove', (e) => {
        // a column in hand, a pinch, or the browser scrolling the page already
        if (e.defaultPrevented || e.touches.length > 1 || !e.cancelable) return drop();
        const { clientX: x, clientY: y } = e.touches[0];
        if (from) {
            const dx = x - from.x;
            const dy = y - from.y;
            if (Math.max(Math.abs(dx), Math.abs(dy)) < DECIDE) {
                if (hasRows(dy)) e.preventDefault();    // let through, it could start the browser's own scrolling
                return;
            }
            from = null;
            if (Math.abs(dx) > Math.abs(dy)) held = { side: 'scrollLeft', start: x };
            else if (hasRows(dy)) held = { side: 'scrollTop', start: y };
            else return;    // the page's
            Object.assign(held, { at: scroller[held.side], moves: [] });
        }
        if (!held) return;
        e.preventDefault();
        const finger = held.side === 'scrollLeft' ? x : y;
        scroller[held.side] = held.at + held.start - finger;
        held.moves.push({ finger, at: e.timeStamp });
        while (e.timeStamp - held.moves[0].at > RECENT_MS) held.moves.shift();
    }, { passive: false });
    scroller.addEventListener('touchend', (e) => {
        if (caught && !held && e.cancelable) e.preventDefault();
        const { side, moves = [] } = held ?? {};
        drop();
        if (moves.length < 2 || e.timeStamp - moves.at(-1).at > RECENT_MS) return;    // held still before letting go
        const [first, last] = [moves[0], moves.at(-1)];
        const speed = (first.finger - last.finger) / Math.max(1, last.at - first.at);
        if (Math.abs(speed) >= SLOWEST) glide(side, speed);
    }, { passive: false });
    scroller.addEventListener('touchcancel', drop);
}
