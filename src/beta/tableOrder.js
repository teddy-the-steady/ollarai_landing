// The viewer's own order of a result table: rows sorted by a column, columns moved (src/app.js renderTableCard).

// One more column when the result mixes Korean and US listed companies (display.companies carries a country only
// then): what the flag before the name says, to sort by. Right after the company column.
export function withCountry(cols, result, label) {
    const companies = result.display?.companies || {};
    const at = cols.findIndex(col => col.format === 'company'
        && new Set(result.rows.map(row => companies[row[col.index]]?.country).filter(Boolean)).size > 1);
    if (at < 0) return cols;
    return [...cols.slice(0, at + 1), { index: cols[at].index, name: '', label, format: 'country' }, ...cols.slice(at + 1)];
}

// The rows' chart buttons as a column: first, so a wide table doesn't push them out of sight
export const withChart = (cols, label) => [{ index: -1, name: '', label, format: 'chart' }, ...cols];

const OWN_KEY = new Set(['country', 'chart']);  // columns added here, not the result's own
export const colKey = (col) => `${OWN_KEY.has(col.format) ? col.format : ''}:${col.index}`;

// cols in the viewer's order (keys); a column the order doesn't know stays at its own place from the left
export function arrange(cols, keys) {
    if (!keys) return cols;
    const byKey = new Map(cols.map(col => [colKey(col), col]));
    const out = keys.map(key => byKey.get(key)).filter(Boolean);
    cols.forEach((col, i) => { if (!out.includes(col)) out.splice(i, 0, col); });
    return out;
}

export function moved(keys, from, to) {
    const out = keys.filter(key => key !== from);
    out.splice(keys.indexOf(to), 0, from);
    return out;
}

// Row numbers in the order of column j. Shown words (companies, countries, 연결 / 별도) sort by what is shown, the rest
// by value. An empty cell, and an amount left in another currency than the column's, can't be ranked: last both ways.
// Equal rows keep the server's order.
export function sortedRows(cells, col, j, descending, locale) {
    const collator = new Intl.Collator(locale, { numeric: true });
    const counts = new Map();
    cells.forEach(row => { if (row[j].currency) counts.set(row[j].currency, (counts.get(row[j].currency) ?? 0) + 1); });
    const currency = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
    const key = (cell) => {
        if (cell.value === null || cell.value === undefined) return null;
        if (cell.currency !== undefined && cell.currency !== currency) return null;
        if (col.format === 'company' || col.format === 'country' || col.values?.[String(cell.value)]) return cell.text;
        if (col.format === 'period') return `${cell.value}|${cell.end ?? ''}`;
        return typeof cell.value === 'number' ? cell.value : String(cell.value);
    };
    const keys = cells.map(row => key(row[j]));
    const compare = (a, b) => {
        if (typeof a === 'number' && typeof b === 'number') return a - b;
        if (typeof a !== typeof b) return typeof a === 'number' ? -1 : 1;
        return collator.compare(a, b);
    };
    return keys.map((_, i) => i).sort((a, b) => {
        if (keys[a] === null || keys[b] === null) return (keys[a] === null) - (keys[b] === null) || a - b;
        return (descending ? -1 : 1) * compare(keys[a], keys[b]) || a - b;
    });
}
