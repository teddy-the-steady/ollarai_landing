// Moving a result table's column by hand (src/app.js renderTableCard): hold a header and the column comes off the
// table, the others make room where it would go, and letting go slides it in there.

const HOLD_MS = 280;    // a header held this long comes off; a mouse or the grip also lifts it by moving
const SLOP = 6;         // px a press may wander and still be a press
const EDGE = 48;        // px from the table's visible sides where it scrolls on
const SETTLE_MS = 200;

// onDrop(from, to): the new order, at once; onLanded(): the column is in its place, draw the table anew.
// pinned(from, to): a column dropped there stays at the left edge while the table is scrolled.
// Returns { watch(th), end() }.
export function columnDrag({ table, scroller, count, pinned, onDrop, onLanded }) {
    let press = null;   // a header held, not off yet
    let drag = null;    // the column in hand

    function release() {
        if (!press) return;
        clearTimeout(press.timer);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        press = null;
    }

    function start(e, th) {
        if (press || drag || e.button || !e.isPrimary) return;
        press = { th, id: e.pointerId, startX: e.clientX, startY: e.clientY, x: e.clientX,
            slides: e.pointerType === 'mouse' || Boolean(e.target.closest('.result-move')) };
        press.timer = setTimeout(lift, HOLD_MS);
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onCancel);
    }

    function onMove(e) {
        if (e.pointerId !== press?.id) return;
        press.x = e.clientX;
        if (!drag) {
            if (Math.hypot(e.clientX - press.startX, e.clientY - press.startY) < SLOP) return;
            if (!press.slides) return release();    // a finger scrolling the table
            lift();
        }
        if (Math.abs(press.x - press.startX) >= SLOP) drag.moved = true;
        update();
    }

    function onUp(e) {
        if (e.pointerId !== press?.id) return;
        if (drag) drop();
        else release();
    }

    function onCancel(e) {
        if (e.pointerId === press?.id) end();
    }

    function onKey(e) {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        end();
    }

    const still = (e) => e.preventDefault();    // the rows under the column in hand stay put

    function lift() {
        clearTimeout(press.timer);
        const { th } = press;
        const from = th.cellIndex;
        const box = scroller.getBoundingClientRect();
        const bottom = Math.min(box.top + scroller.clientHeight, table.getBoundingClientRect().bottom);
        // Only the rows in view: a table may have thousands. A chart opened under a row has no columns
        const rows = [...table.rows].filter(tr => {
            if (tr.classList.contains('result-chart-row')) return false;
            const r = tr.getBoundingClientRect();
            return tr.parentNode.tagName === 'THEAD' || (r.bottom > box.top && r.top < bottom);
        });
        const columns = [...th.parentNode.children].slice(0, count()).map((head, i) => ({
            width: head.getBoundingClientRect().width, cells: rows.map(tr => tr.children[i]), shift: 0 }));
        // where they lie in the table, not where a pinned one is seen
        columns.reduce((left, col) => { col.left = left; return left + col.width; }, 0);

        const rect = th.getBoundingClientRect();
        const ghost = document.createElement('div');
        ghost.className = 'result-table result-ghost';
        ghost.inert = true;
        ghost.setAttribute('aria-hidden', 'true');
        Object.assign(ghost.style, { left: `${rect.left}px`, top: `${box.top}px`, width: `${rect.width}px`, height: `${bottom - box.top}px` });
        [...columns[from].cells].reverse().forEach(cell => {    // the header last: over the rows scrolled under it
            const r = cell.getBoundingClientRect();
            const copy = cell.cloneNode(true);
            Object.assign(copy.style, { top: `${r.top - box.top}px`, height: `${r.height}px` });
            ghost.appendChild(copy);
        });
        document.body.appendChild(ghost);

        drag = { from, to: from, columns, ghost, startLeft: rect.left, left: rect.left, moved: false, frame: 0 };
        table.classList.add('is-dragging');
        columns[from].cells.forEach(cell => cell.classList.add('is-slot'));
        document.documentElement.classList.add('is-column-dragging');
        window.addEventListener('keydown', onKey);
        window.addEventListener('wheel', still, { passive: false });
        void ghost.offsetWidth;     // from flat on the table to off it
        ghost.classList.add('is-up');
        drag.frame = requestAnimationFrame(tick);
    }

    // At the table's sides it scrolls on under the column
    function tick() {
        if (!drag) return;
        if (drag.moved) {
            const left = scroller.getBoundingClientRect().left;
            const right = left + scroller.clientWidth;
            const past = press.x < left + EDGE ? press.x - left - EDGE : press.x > right - EDGE ? press.x - right + EDGE : 0;
            const before = scroller.scrollLeft;
            if (past) scroller.scrollLeft += Math.sign(past) * Math.ceil(Math.min(Math.abs(past), EDGE) / 4);
            if (scroller.scrollLeft !== before) update();
        }
        drag.frame = requestAnimationFrame(tick);
    }

    function update() {
        if (!drag.moved) return;
        const { from, columns, ghost } = drag;
        const { width } = columns[from];
        const box = scroller.getBoundingClientRect();
        const wanted = drag.startLeft + press.x - press.startX;
        drag.left = Math.max(box.left - width / 2, Math.min(wanted, box.left + scroller.clientWidth - width / 2));
        ghost.style.translate = `${drag.left - drag.startLeft}px`;

        // A column gives way once the one in hand covers half of it
        const left = drag.left - table.getBoundingClientRect().left;
        const middle = (i) => columns[i].left + columns[i].width / 2;
        let to = from;
        while (to > 0 && left < middle(to - 1)) to--;
        if (to === from) while (to < columns.length - 1 && left + width > middle(to + 1)) to++;
        if (to === drag.to) return;
        drag.to = to;
        columns.forEach((col, i) => {
            const shift = i === from ? slotLeft() - col.left
                : i > from && i <= to ? -width
                : i < from && i >= to ? width : 0;
            if (shift === col.shift) return;
            col.shift = shift;
            col.cells.forEach(cell => { cell.style.transform = shift ? `translateX(${shift}px)` : ''; });
        });
    }

    function slotLeft() {
        const { from, to, columns } = drag;
        return to > from ? columns[to].left + columns[to].width - columns[from].width : columns[to].left;
    }

    function drop() {
        const { from, to, ghost, startLeft, left } = drag;
        release();
        cancelAnimationFrame(drag.frame);
        // the click this release makes is not a sort
        const swallow = (e) => { e.stopPropagation(); e.preventDefault(); };
        window.addEventListener('click', swallow, true);
        setTimeout(() => window.removeEventListener('click', swallow, true), 0);

        let place = table.getBoundingClientRect().left + slotLeft();
        if (pinned(from, to)) place = Math.max(place, scroller.getBoundingClientRect().left);
        if (from !== to) onDrop(from, to);
        const landed = () => {
            end();
            if (from !== to) onLanded();
        };
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return landed();
        ghost.classList.remove('is-up');
        ghost.animate([{ translate: `${left - startLeft}px` }, { translate: `${place - startLeft}px` }],
            { duration: SETTLE_MS, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' })
            .onfinish = () => { if (drag?.ghost === ghost) landed(); };
    }

    // Everything back as it was drawn
    function end() {
        release();
        if (!drag) return;
        cancelAnimationFrame(drag.frame);
        drag.ghost.remove();
        table.classList.remove('is-dragging');
        drag.columns.forEach(col => col.cells.forEach(cell => {
            cell.classList.remove('is-slot');
            cell.style.transform = '';
        }));
        document.documentElement.classList.remove('is-column-dragging');
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('wheel', still);
        drag = null;
    }

    // A header that can be held. A finger holding it moves the column, not the page: listened to from the start (added
    // later, the browser ignores it), and on headers alone - the rows scroll as the browser does it
    function watch(th) {
        th.addEventListener('pointerdown', (e) => start(e, th));
        th.addEventListener('touchmove', (e) => { if (drag && e.cancelable) e.preventDefault(); }, { passive: false });
    }
    table.addEventListener('contextmenu', (e) => { if (drag) e.preventDefault(); });

    return { watch, end };
}
