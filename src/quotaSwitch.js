// The terms of 2026-12-27 (제7조, 제12조): free 10 a day and 50 a month, Pro on sale from then (server auth.QUOTA_SWITCH_AT).
// Until then the pages keep today's plans with a notice; [data-before-switch] / [data-after-switch] swap at
// midnight Korea time by the viewer's clock, with no deploy. Remove both (and this file) once the date has passed.
export const QUOTA_SWITCH_AT = new Date('2026-12-27T00:00:00+09:00');

export function quotaSwitched(now = new Date()) {
    return now >= QUOTA_SWITCH_AT;
}

export function applyQuotaSwitch(root = document) {
    const after = quotaSwitched();
    root.querySelectorAll('[data-before-switch]').forEach(node => node.classList.toggle('hidden', after));
    root.querySelectorAll('[data-after-switch]').forEach(node => node.classList.toggle('hidden', !after));
}
