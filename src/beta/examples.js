import { api } from './api.js';

// Example questions under the question box, one per group picked at random on each page load, from
// GET /examples: worded by the backend from the newest filings and checked the night before
// (ollarai_backend common/example_questions.py), {group: [question, ...]}. One more comes from
// NEW_QUESTIONS below: kinds the nightly job doesn't write yet.

const pick = (list) => list[Math.floor(Math.random() * list.length)];

// Server chips under the question box - fewer than the groups, so each load shows a different mix
const SHOWN = 3;

// Kinds added with the backend's 8th parallel run (newdata/guidance, recent, category, themes): company
// guidance and KPIs, buybacks / dividends, theme stocks. No market data in them, so every account can ask
// them like the server's chips. Kept only when right in that run (or its rerun after the fixes) or
// a close rewording, and asked live at least twice (2026-12-17) with the right rows and no notice.
// Dropped then: guidance growth vs a year ago (Adobe, no answer), Japanese 原発 margin (wrong figures).
// The 2025s are the latest full year: move them on once 2026 annual reports are in (spring 2027).
const NEW_QUESTIONS = {
    ko: [
        '브로드컴 다음 분기 매출 가이던스',
        'HBM 관련 종목 2025년 매출액 상위 5개사',
        '2025년 자사주 매입 상위 5개 기업',
        '인튜이티브 서지컬 다빈치 설치 대수',
        '국내 변압기 관련주 2025년 매출 상위 3',
        '세일즈포스 올해 매출 가이던스',
        'SMR 관련주 2025년 영업이익 상위 5',
        '애플 2025년 자사주 매입에 얼마 썼어?',
        '국내 게임사 중 2025년 영업이익률 20% 넘는 곳',
        '브로드컴 다음 분기 AI 반도체 매출 가이던스',
        '비만약 관련주 2025년 매출 상위 5개',
        '2025년 배당금 지급액 상위 5개 기업',
        '원전 관련주 2025년 영업이익률 상위 5',
        '인튜이티브 서지컬 다빈치 수술 건수 최근 2개 분기',
        '양극재 관련주 2025년 매출 상위 5',
        '인튜이트 이번 회계연도 매출 가이던스',
        '국내 방산주 2025년 영업이익 상위 5',
        '국내 은행들 2025년 순이익 합계',
        '웹툰 플랫폼 회사들 2025년 매출',
    ],
    en: [
        'Broadcom revenue guidance for next quarter',
        'Top 5 HBM-related companies by 2025 revenue',
        'Top 5 companies by share buybacks in 2025',
        "Intuitive Surgical's da Vinci installed base",
        'Top 5 US defense companies by 2025 revenue',
        "Salesforce's revenue guidance for this fiscal year",
        'Top 5 obesity drug stocks by 2025 revenue',
        'How much did Apple spend on share buybacks in 2025?',
        'Broadcom next quarter AI semiconductor revenue guidance',
        'Top 5 nuclear power stocks by 2025 operating margin',
        'Top 5 companies by total dividends paid in 2025',
        'Intuitive Surgical da Vinci procedures last 2 quarters',
        'SMR related stocks top 5 by 2025 operating profit',
        'Intuit revenue guidance this fiscal year',
        'Top 3 US-listed uranium stocks by 2025 revenue',
    ],
    ja: [
        'ブロードコムの次四半期の売上高ガイダンス',
        'HBM関連銘柄の2025年売上高上位5社',
        '2025年の自社株買い上位5社',
        'インテュイティブ・サージカルのダビンチ設置台数',
        '肥満薬関連株の2025年売上高上位5社',
        'セールスフォースの今期の売上高ガイダンス',
        'SMR関連株2025年営業利益上位5',
        '2025年のアップルの自社株買いの金額はいくら？',
        'ブロードコムの次四半期AI半導体売上高ガイダンス',
        '米国上場のウラン関連株の2025年売上高上位3銘柄',
        '2025年 配当金支払額上位5社',
        'インテュイットの今期の売上高ガイダンス',
        '韓国の防衛関連株 2025年営業利益上位5',
    ],
};
const NEW_SHOWN = 1;

// One question from each of SHOWN random groups, in group order, then the next NEW_SHOWN of NEW_QUESTIONS
// in turn
export async function exampleQuestions(lang) {
    const groups = await api(`/examples?lang=${lang}`, { auth: false }).then(data => data?.groups || {}).catch(() => ({}));
    const lists = Object.values(groups).filter(questions => questions?.length);
    while (lists.length > SHOWN) lists.splice(Math.floor(Math.random() * lists.length), 1);
    // A chip ends with "?" or no mark: older nights' wordings may still end with "." / "。"
    return [
        ...lists.map(pick).map(question => question.trim().replace(/[.。．]+$/u, '').trimEnd()),
        ...nextInTurn(NEW_QUESTIONS[lang] || NEW_QUESTIONS.en, `ollarai-new-example:${lang}`, NEW_SHOWN),
    ];
}

// The next n questions of a list in turn: each page load moves n along (random when storage is blocked)
function nextInTurn(list, key, n = 1) {
    let start;
    try {
        const last = Number.parseInt(localStorage.getItem(key), 10);
        start = Number.isInteger(last) ? (last + 1) % list.length : Math.floor(Math.random() * list.length);
        localStorage.setItem(key, String((start + n - 1) % list.length));
    } catch {
        start = Math.floor(Math.random() * list.length);
    }
    return Array.from({ length: Math.min(n, list.length) }, (_, i) => list[(start + i) % list.length]);
}
