// Mini chart of a chart-pattern event (GET /history/{id}/chart - server pipeline/pattern_charts.py): candles as
// an index (the window's first close = 100), the pattern's points as markers, its lines, the neckline / target /
// stop as price lines with their distance from the last close, the moving averages as lines. No price reaches the page: the server sends the
// index and approximations only (PRICE_DATA_LICENSING_PLAN.md §5.3) - the range is shown as text beside it.
// Lightweight Charts (Apache-2.0, TradingView attribution logo kept) is loaded only when a chart opens.
import { lang, t } from './i18n.js';
import { currentTheme } from '../theme.js';

// Korean / Japanese charts: rising red, falling blue; English: green / red
const UP_RED = lang === 'ko' || lang === 'ja';
const UP = UP_RED ? '#ef4444' : '#22c55e';
const DOWN = UP_RED ? '#3b82f6' : '#ef4444';
// Axis text, grid, and the neutral lines / markers follow the page theme (redrawn on `themechange`)
const PALETTES = {
    dark: { text: '#94a3b8', grid: 'rgba(255,255,255,0.04)', border: 'rgba(255,255,255,0.08)', neutral: '#e2e8f0', neckline: '#fbbf24', level: '#94a3b8' },
    light: { text: '#64748b', grid: 'rgba(15,23,42,0.06)', border: 'rgba(15,23,42,0.12)', neutral: '#475569', neckline: '#d97706', level: '#64748b' },
};
const palette = () => PALETTES[currentTheme()];
// The neckline only: no target / stop price is drawn (server pattern_charts.py - not investment advice)
const levelColor = (kind, p) => (kind === 'neckline' ? p.neckline : p.level);
const chromeOptions = (p) => ({
    layout: { textColor: p.text },
    grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
    rightPriceScale: { borderColor: p.border },
    timeScale: { borderColor: p.border },
});
// Moving averages (server `ma`: 5 / 20 / 60 / 120 days, or 5 / 10 / 20 / 60 weeks on weekly bars), by order
const MA_COLORS = ['#f472b6', '#fb923c', '#38bdf8', '#a78bfa'];
const MARKET_LINE = '#0ea5e9';
// The years laid over each other: the past ones recede, the newest and the average carry the colour
const YEAR_COLORS = {
    dark: { past: '#64748b', picked: '#e2e8f0', newest: '#d97706', average: '#0ea5e9' },
    light: { past: '#94a3b8', picked: '#334155', newest: '#d97706', average: '#0284c7' },
};
const maWeekly = (chart) => chart.timeframe === 'W' || chart.bars === 'W';

let libraryPromise = null;
const library = () => (libraryPromise ??= import('lightweight-charts'));

// "약 6.8만~7.4만원" / "about $60-$110": the window's lowest low and highest high, as the server rounded them
const WON_UNITS = { ko: ['억', '만', '원'], ja: ['億', '万', 'ウォン'] };

function rangeText(range) {
    const units = WON_UNITS[lang];
    const fmt = (v) => {
        if (range.currency !== 'KRW') return `$${v.toLocaleString('en-US')}`;
        if (!units) return `₩${v.toLocaleString('en-US')}`;
        if (v >= 1e8) return `${+(v / 1e8).toFixed(2)}${units[0]}`;
        if (v >= 1e4) return `${+(v / 1e4).toFixed(1)}${units[1]}`;
        return v.toLocaleString('en-US');
    };
    const unit = range.currency === 'KRW' && units ? units[2] : '';
    return t('result.chart.range', { min: fmt(range.min), max: fmt(range.max), unit });
}

const signed = (n) => `${n > 0 ? '+' : ''}${n}%`;

function header(chart) {
    const box = document.createElement('div');
    box.className = 'pattern-chart-head';
    const title = document.createElement('strong');
    title.textContent = chart.label?.[lang] ?? chart.label?.en ?? chart.pattern;
    box.appendChild(title);
    // a day state (long candle, cross ... - "PriceEvents") or a window screen's days has no status, only its
    // day - a window its first ~ last session
    const facts = chart.status ? [t(`result.chart.status.${chart.status}`)] : [];
    if (chart.timeframe === 'W' || chart.bars === 'W') facts.push(t('result.chart.weekly'));
    const d = chart.dates;
    const dot = (s) => s.replaceAll('-', '.');
    if (d.event) facts.push(d.start ? `${dot(d.start)} ~ ${dot(d.event)}` : dot(d.event));
    else if (d.breakout) facts.push(t('result.chart.breakout', { date: d.breakout.replaceAll('-', '.') }));
    else if (d.completion) facts.push(t('result.chart.completion', { date: d.completion.replaceAll('-', '.') }));
    const meta = document.createElement('span');
    meta.textContent = facts.filter(Boolean).join(' · ');
    box.appendChild(meta);
    return box;
}

function footer(chart) {
    const box = document.createElement('div');
    box.className = 'pattern-chart-foot';
    const lines = [t('result.chart.index')];
    if (chart.level_range) lines.push(rangeText(chart.level_range));     // a market has no price
    chart.levels.forEach(lv => lines.push(`${t(`result.chart.level.${lv.kind}`)} ${signed(lv.pct_from_last)}`));
    lines.forEach(text => {
        const span = document.createElement('span');
        span.textContent = text;
        box.appendChild(span);
    });
    (chart.ma ?? []).forEach((ma, i) => {
        const span = document.createElement('span');
        span.style.color = MA_COLORS[i % MA_COLORS.length];
        span.textContent = `— ${t(maWeekly(chart) ? 'result.chart.ma_weekly' : 'result.chart.ma', { n: ma.period })}`;
        box.appendChild(span);
    });
    const note = document.createElement('p');
    note.className = 'pattern-chart-disclaimer';
    // a plain price chart (server generic_keys: price / price_day) classifies nothing
    const plain = chart.pattern === 'price' || chart.pattern === 'price_day' || chart.pattern === 'range';
    note.textContent = t(plain ? 'result.chart.disclaimer_price' : 'result.chart.disclaimer');
    box.appendChild(note);
    return box;
}

// The same month or occasion of several years (server market_charts.py `years`): a line per year by its session,
// their average, and a button per line - it names the line's change (at the cursor, else at its end) and, pressed,
// brings it to the front
async function renderYearsChart(container, chart) {
    const { createChart, CrosshairMode } = await library();
    const head = document.createElement('div');
    head.className = 'pattern-chart-head';
    const title = document.createElement('strong');
    title.textContent = chart.label?.[lang] ?? chart.label?.en;
    const meta = document.createElement('span');
    const years = chart.years;
    meta.textContent = t('result.chart.years', { from: years[0].year, to: years.at(-1).year });
    head.append(title, meta);
    const area = document.createElement('div');
    area.className = 'pattern-chart-area';
    const legend = document.createElement('div');
    legend.className = 'pattern-chart-years';
    const foot = document.createElement('div');
    foot.className = 'pattern-chart-foot';
    const axis = document.createElement('span');
    axis.textContent = t(`result.chart.index_${chart.zero}`);
    const note = document.createElement('p');
    note.className = 'pattern-chart-disclaimer';
    note.textContent = t('result.chart.disclaimer_price');
    foot.append(axis, note);
    container.replaceChildren(head, area, legend, foot);

    // the chart needs times: a session's number as a day
    const DAY = 86400;
    const OFFSET = 1000;
    const session = (time) => time / DAY - OFFSET;
    const sessionName = (time) => {
        const n = session(time);
        return chart.zero === 'day' ? (n ? `D${n > 0 ? '+' : ''}${n}` : 'D') : n ? t('result.chart.session', { n }) : t('result.chart.session_before');
    };
    const chrome = chromeOptions(palette());
    const view = createChart(area, {
        height: 260,
        ...chrome,
        timeScale: { ...chrome.timeScale, tickMarkFormatter: sessionName },
        layout: { ...chrome.layout, background: { color: 'transparent' }, fontSize: 11, attributionLogo: true },
        crosshair: { mode: CrosshairMode.Normal },
        localization: { priceFormatter: (v) => v.toFixed(1), timeFormatter: sessionName },
        handleScroll: false,
        handleScale: false,
    });
    const newest = years.at(-1).year;
    const rows = years.map(y => ({ id: y.year, name: String(y.year), points: y.points, role: y.year === newest ? 'newest' : 'past' }));
    if (chart.average.length) {
        rows.push({ id: 'average', name: t('result.chart.average', { n: chart.average_years }), points: chart.average, end: chart.average_end, role: 'average' });
    }
    let picked = null;
    const color = (row) => YEAR_COLORS[currentTheme()][row.id === picked && row.role === 'past' ? 'picked' : row.role];
    const width = (row) => (row.id === picked || row.role === 'average' ? 3 : row.role === 'newest' ? 2 : 1);
    const change = (value) => `${value > 100 ? '+' : ''}${(value - 100).toFixed(1)}%`;
    rows.forEach(row => {
        row.values = new Map(row.points);
        row.line = view.addLineSeries({ priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: row.role !== 'past' });
        row.line.setData(row.points.map(([n, value]) => ({ time: (n + OFFSET) * DAY, value })));
        row.button = document.createElement('button');
        row.button.type = 'button';
        row.key = document.createElement('i');
        row.text = document.createElement('span');
        row.button.append(row.key, row.text);
        row.button.addEventListener('click', () => {
            picked = picked === row.id ? null : row.id;
            paint();
        });
        legend.appendChild(row.button);
    });
    const name = (n) => rows.forEach(row => {
        const [last, end] = row.points.at(-1);
        // a year whose day has only just come has no change after it yet
        const value = n != null ? row.values.get(n) : last > 0 ? row.end ?? end : null;
        row.text.textContent = `${row.name} ${value == null ? '–' : change(value)}`;
    });
    const paint = () => rows.forEach(row => {
        row.line.applyOptions({ color: color(row), lineWidth: width(row) });
        row.key.style.background = color(row);
        row.button.classList.toggle('is-active', row.id === picked);
        row.button.setAttribute('aria-pressed', String(row.id === picked));
    });
    name(null);
    paint();
    view.subscribeCrosshairMove(e => name(e.time == null ? null : session(e.time)));
    view.timeScale().fitContent();

    const onTheme = () => {
        if (!area.isConnected) return window.removeEventListener('themechange', onTheme);
        view.applyOptions(chromeOptions(palette()));
        paint();
    };
    window.addEventListener('themechange', onTheme);
    const resize = new ResizeObserver(() => {
        view.applyOptions({ width: area.clientWidth });
        view.timeScale().fitContent();
    });
    resize.observe(area);
    return () => {
        window.removeEventListener('themechange', onTheme);
        resize.disconnect();
        view.remove();
    };
}

// Draws `chart` into `container`; returns a function that removes it (the chart listens to resizes)
export async function renderPatternChart(container, chart) {
    if (chart.years) return renderYearsChart(container, chart);
    const { createChart, CrosshairMode } = await library();
    container.replaceChildren(header(chart));
    const area = document.createElement('div');
    area.className = 'pattern-chart-area';
    container.append(area, footer(chart));

    let p = palette();
    const chrome = chromeOptions(p);
    const view = createChart(area, {
        height: 260,
        ...chrome,
        // fitContent stops at 0.5px a bar by default: years of days had lost their first ones
        timeScale: { ...chrome.timeScale, minBarSpacing: 0.05 },
        layout: { ...chrome.layout, background: { color: 'transparent' }, fontSize: 11, attributionLogo: true },
        crosshair: { mode: CrosshairMode.Normal },
        localization: { priceFormatter: (v) => v.toFixed(1) },
        handleScroll: false,
        handleScale: false,
    });
    // a whole market (server market_charts.py) has one level a day: a line, no candles and no volume
    const candles = chart.line
        ? view.addLineSeries({ color: MARKET_LINE, lineWidth: 2, priceLineVisible: false, lastValueVisible: false })
        : view.addCandlestickSeries({
            upColor: UP, downColor: DOWN, borderUpColor: UP, borderDownColor: DOWN, wickUpColor: UP, wickDownColor: DOWN,
            priceLineVisible: false, lastValueVisible: false,
        });
    candles.setData(chart.line ? chart.line.map(([time, value]) => ({ time, value }))
        : chart.candles.map(([time, open, high, low, close]) => ({ time, open, high, low, close })));

    const volume = view.addHistogramSeries({ priceScaleId: '', priceFormat: { type: 'volume' }, lastValueVisible: false,
        priceLineVisible: false });
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    candles.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: chart.line ? 0.08 : 0.22 } });
    volume.setData(chart.volume.map(([time, value], i) => ({
        time, value: value ?? 0,
        color: chart.candles[i] && chart.candles[i][4] >= chart.candles[i][1] ? `${UP}55` : `${DOWN}55`,
    })));

    (chart.ma ?? []).forEach((ma, i) => {
        const line = view.addLineSeries({ color: MA_COLORS[i % MA_COLORS.length], lineWidth: 1, priceLineVisible: false,
            lastValueVisible: false, crosshairMarkerVisible: false });
        line.setData(ma.points.map(([time, value]) => ({ time, value })));
    });
    const neutralLines = chart.lines.map(seg => {
        const line = view.addLineSeries({ color: p.neutral, lineWidth: 1, lineStyle: 2, priceLineVisible: false,
            lastValueVisible: false, crosshairMarkerVisible: false });
        // two points on the same bar (a one-day level) can't be a series: drawn as the price line instead
        if (seg[0].time !== seg[1].time) line.setData([...seg].sort((a, b) => (a.time < b.time ? -1 : 1)));
        return line;
    });
    const priceLines = chart.levels.map(lv => [lv.kind, candles.createPriceLine({
        price: lv.value, color: levelColor(lv.kind, p), lineWidth: 1, lineStyle: 1, axisLabelVisible: true,
        title: `${t(`result.chart.level.${lv.kind}`)} ${signed(lv.pct_from_last)}`,
    })]);
    const bull = chart.direction === 'bull';
    const markers = () => chart.points.map(pt => ({
        time: pt.time,
        position: pt.value <= (chart.candles.find(c => c[0] === pt.time)?.[3] ?? pt.value) + 0.05 ? 'belowBar' : 'aboveBar',
        // no direction (a window screen's days, a volume spike): neutral
        color: chart.direction == null ? p.neutral : bull ? UP : DOWN,
        shape: 'circle',
        text: pt.label,
    })).sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
    candles.setMarkers(markers());
    view.timeScale().fitContent();

    const onTheme = () => {
        // the result was cleared without closing the chart
        if (!area.isConnected) return window.removeEventListener('themechange', onTheme);
        p = palette();
        view.applyOptions(chromeOptions(p));
        neutralLines.forEach(line => line.applyOptions({ color: p.neutral }));
        priceLines.forEach(([kind, line]) => line.applyOptions({ color: levelColor(kind, p) }));
        candles.setMarkers(markers());
    };
    window.addEventListener('themechange', onTheme);

    const resize = new ResizeObserver(() => view.applyOptions({ width: area.clientWidth }));
    resize.observe(area);
    return () => {
        window.removeEventListener('themechange', onTheme);
        resize.disconnect();
        view.remove();
    };
}
