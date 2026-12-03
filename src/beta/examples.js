import { api } from './api.js';

// Example questions under the question box, one per group picked at random on each page load, all from
// GET /examples: worded by the backend from the newest filings and checked on Quick the night before
// (ollarai_backend common/example_questions.py), {group: [question, ...]}. No list of our own - when the
// server has none or can't be reached, no chips are shown.

const pick = (list) => list[Math.floor(Math.random() * list.length)];

// Chips under the question box - fewer than the groups, so each load shows a different mix
const SHOWN = 4;

// One question from each of SHOWN random groups, in group order; [] when the server has none
export async function exampleQuestions(lang) {
    const groups = await api(`/examples?lang=${lang}`, { auth: false }).then(data => data?.groups || {}).catch(() => ({}));
    const lists = Object.values(groups).filter(questions => questions?.length);
    while (lists.length > SHOWN) lists.splice(Math.floor(Math.random() * lists.length), 1);
    // A chip ends with "?" or no mark: older nights' wordings may still end with "." / "。"
    return lists.map(pick).map(question => question.trim().replace(/[.。．]+$/u, '').trimEnd());
}

// Pro-only examples: share prices / market data are answered on 정밀 답변 for paid accounts only
// (ollarai_backend pipeline/price_preview.py, paid_only / precise_only). Taken from the backend's sets
// (pipeline_test_logs/ai_beta/newdata: slang / quant / quant2 / chart / mholdout / patterns /
// patterns_sequence), and kept only when asked live twice on Precise as the test account (2026-11-25)
// came back with rows that answer the question, no notice and no time-out - a pattern set "passes" in the
// backend's runs on 0 rows too, which shows the user "couldn't find any". Dropped then: 상따 / 점상 (the
// slang went unread), MACD golden cross (read as the moving-average one), single-company patterns
// (네이버 쌍바닥), bullish engulfing / bull flag on one market (often none that day), 원형 바닥 + 신고가,
// a 5% gap down on NYSE (timed out), and ones that failed one of the two runs. A chip has to read at a
// glance: short, no explanation in brackets, and no clipped slang (맥디 골크) - investor terms like
// 장대양봉 / 상한가 / 동전주 are fine. Listed with the kinds taking turns so the two shown together mostly differ.
// Chart questions added 2026-12-03 from the backend's chart_holdout10 / chart_holdout11 turns labelled right
// (with rows, no notice): RSI / Bollinger, weekly MACD, prior-high breakout + growth / PER, how far after a pattern.
const PRO_QUESTIONS = {
    ko: [
        '오늘 장대양봉 나온 나스닥 종목 거래량 상위 5개',
        '테슬라 20일선 이격도 몇 %야?',
        '역헤드앤숄더 패턴 보이는 코스피 종목 알려줘',
        '오늘 MACD 데드크로스 난 미국 종목 중 시가총액 상위 5개',
        '오늘 52주 신저가 찍은 나스닥 종목 시가총액 상위 5개',
        '삼각수렴 패턴 후에 주가는 보통 어디까지 올라갔어?',
        'PBR 1배 미만에 ROE 10% 넘는 코스피 기업 시총 순으로 5개',
        '지금 컵앤핸들 만들고 있는 나스닥 종목',
        '반도체 주식 중 전고점 돌파한 거 있어?',
        '주가 1만원 이하 코스피 종목 중 최근 일주일 상승률 상위 5개',
        '테슬라 시총이 2025년 매출의 몇 배인지 알려줘',
        '삼성전자 주봉 MACD 신호 어떻게 돼?',
        '최근 20거래일 안에 쌍바닥 돌파한 코스피 종목',
        '엔비디아 PER이 미국 반도체 회사 평균 PER보다 높아?',
        '최근에 망치형, 도지, 장악형 중에 어떤 캔들이 가장 많이 보여?',
        '코스피 종목 중 최근 고점과 저점을 모두 높이고 있는 종목 몇 개야?',
        '삼중바닥 찍고 장대양봉 나온 국내 상장 종목',
        '전고점 돌파한 주식 중 최근 3년 연속 영업이익이 늘고 PER 15 이하인 종목',
        '어제 코스피 거래대금 상위 5개',
        '코스닥에서 최근 5거래일 연속 오른 종목 거래량 상위 5개',
        'AMD PBR이 미국 반도체 회사들 평균보다 낮은 편이야?',
        '원형 바닥 패턴 보이는 주식 있어?',
        '코스닥 소형주 중 최근 일주일 30% 넘게 급등한 종목',
        '최근 6개월 동안 주가가 2배 이상 오른 나스닥 종목',
        '한국항공우주 지금 RSI랑 볼린저밴드 어떻게 보여?',
        '오늘 52주 신고가를 돌파하면서 거래량이 20일 평균의 3배 이상인 종목',
        '52주 최고가 대비 반토막 난 나스닥 종목 몇 개야?',
        '반도체 업종에서 헤드앤숄더 패턴 있는 주식',
        '최근 10거래일 안에 박스권 돌파한 나스닥 종목',
        '나스닥 동전주 중 오늘 거래량 상위 5개',
        '연속 상승 중인 주식 중 거래량 많은 순으로 10개',
        '오늘 5일선이 20일선을 골든크로스한 뉴욕증권거래소 종목 거래량 상위 5개',
        '어제 상한가 간 종목 알려줘',
        '가짜 돌파 패턴 보이는 코스피 종목',
        '어제 3% 이상 갭상승으로 시작한 코스닥 종목 거래대금 순으로 5개',
        '최근 5거래일 V자 반등 나온 미국 상장 종목',
        '최근 3거래일 망치형 나온 국내 상장 종목',
        '마이크로소프트 주가가 50일 이동평균선보다 몇 % 위에 있어?',
    ],
    en: [
        'Which Korean stocks hit the daily limit up on the latest trading day?',
        'KOSDAQ stocks forming a double top right now',
        'Stocks with an inverse head and shoulders pattern on KOSPI',
        'Nasdaq stocks with a MACD bullish crossover in the last 3 trading days, top 5 by volume',
        'Top 10 Nasdaq stocks by 3-month return',
        'Are gaps up or down more common lately?',
        'US companies with P/B under 3 and ROE above 20%: top 5 by 6-month stock return',
        'Korean-listed stocks forming a bull flag right now',
        'Stocks that broke out to a new 52-week high today on volume at least 3x their 20-day average',
        'What are the 5 largest US companies by market cap?',
        'Stocks that broke above their prior high with 20%+ profit growth and P/E under 15',
        'How many Nasdaq stocks are making higher highs and higher lows?',
        'KOSDAQ stocks forming a head and shoulders right now',
        'Screen semiconductor stocks for moving average alignment on the daily chart',
        "Apple's market cap is how many times its 2025 net income?",
        'Which KOSPI stocks show a false breakout right now?',
        'US-listed stocks that broke out of a Darvas box in the last 10 trading days',
    ],
    ja: [
        '今日大陽線が出たナスダック銘柄、出来高上位5',
        '今三尊を形成中の韓国上場の銘柄',
        '週足でカップウィズハンドルを形成中の米国上場の銘柄',
        'メタのPER、PBR、ROEを教えて',
        '半導体株でヘッドアンドショルダーパターンがある銘柄は?',
        '直近3営業日でMACDがシグナルを上抜けたナスダック銘柄、出来高上位5',
        '2025年の営業利益率が30%以上の米国企業、時価総額上位5社',
        '直近5営業日でトリプルボトムを上抜けした米国上場の銘柄',
        '直近5営業日でフラッグを上抜けした韓国上場の銘柄',
        'PBR1倍割れでROE10%以上の韓国企業、時価総額上位5社',
        '半導体業界で逆ヘッドアンドショルダーの銘柄をスクリーニングして',
        '今日陽のはらみ線が出たKOSPIの銘柄はいくつ?',
        'フラッグを付けた後に52週高値を更新したKOSDAQの銘柄',
        '今ダブルトップを形成中の韓国上場の銘柄',
    ],
};

// Pro-only examples on the newer data (ollarai_backend INVESTOR_FLOWS_PLAN.md): KRX investor flows
// (foreign / institution / individual / pension net buying) and short selling volume and ratio, and for US
// stocks short interest, insider trades (Form 4) and 13F holdings - all paid only, from 2026-10-01.
// Taken from the backend's newdata/flows and newdata/us_ownership sets (passed on Precise, 2026-12-02) and
// flow_holdout1 turns labelled right. Korean short *balance* is left out: KRX doesn't send it, so it's
// answered with a not-provided notice. Kinds take turns (KR flows / short / insider / 13F).
const PRO_DATA_QUESTIONS = {
    ko: [
        '최근 5거래일 외국인 순매수 상위 10종목',
        '공매도 비율 높은 미국 주식 10개',
        '최근 3개월 내부자 매수 금액 많은 미국 기업 상위 10개',
        '버크셔 해서웨이가 보유한 종목 상위 10개',
        '연기금이 최근 한 달 동안 가장 많이 산 종목 10개',
        '공매도 비중이 20일 평균 대비 가장 많이 늘어난 종목 5개',
        '엔비디아 최근 한 달 동안 주식 판 내부자들',
        '지난 분기 신규 기관 투자자가 가장 많이 생긴 종목 5개',
        '개인이 최근 20일간 가장 많이 순매수한 코스피 종목 5개',
        '테슬라 공매도 잔고 추이',
        '최근 3개월 CEO가 자사주를 장내 매수한 기업, 내부자 매수 금액 상위 5곳',
        '애플 최대 기관 주주 5곳',
        '삼성전자 최근 5거래일 외국인 일별 순매수',
        '최근 공매도 비중 높은 주식 중에서 PER 15 이하인 건 뭐가 있어?',
        '최근 3개월 내부자 여러 명이 같이 산 클러스터 매수 종목 중 매수 금액 상위 5개',
        '캐시 우드 아크 보유 종목 상위 5개',
        '최근 5일 거래대금 대비 외국인 순매수 비율이 높은 종목 5개',
        '공매도 잔고 증가율이 가장 큰 미국 종목 5개',
    ],
    en: [
        'Top 10 Korean stocks by foreign net buying over the last 5 trading days',
        'Top 10 most shorted US stocks by short interest percent of shares',
        'Top 10 US companies by insider buying in the last 3 months',
        "Berkshire Hathaway's top 10 holdings",
        'Which 5 KOSPI stocks did retail investors net buy the most over the last 20 trading days?',
        'Tesla short interest over the last few reports',
        'Who sold NVIDIA shares among insiders in the last month?',
        'Top 5 institutional holders of Apple',
        'Top 10 KOSDAQ stocks by short selling ratio today',
        'Which 5 US stocks had the biggest percentage increase in short interest?',
        'Stocks with cluster insider buying in the last 90 days, top 5 by dollars bought',
        "Top 5 US stocks held by Korea's National Pension Service",
    ],
    ja: [
        '直近5営業日の外国人純買い越し上位10銘柄',
        '空売りの買い戻し日数が長い米国株上位5',
        '直近3か月でインサイダーの買いが多い米国企業トップ10',
        'バークシャー・ハサウェイの保有銘柄上位10',
        '最近空売りが増えた銘柄上位10',
        'テスラの空売り残高',
        'エヌビディアの機関投資家保有比率',
        'サムスン電子の空売り比率',
    ],
};

const PRO_SHOWN = 2;
const PRO_DATA_SHOWN = 2;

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

// PRO_SHOWN hard Pro questions and PRO_DATA_SHOWN on the investor flow / short / insider / 13F data,
// the next ones of each in turn per load
export function proExampleQuestions(lang) {
    return [
        ...nextInTurn(PRO_QUESTIONS[lang] || PRO_QUESTIONS.en, `ollarai-pro-example:${lang}:hard`, PRO_SHOWN),
        ...nextInTurn(PRO_DATA_QUESTIONS[lang] || PRO_DATA_QUESTIONS.en, `ollarai-pro-example:${lang}:data`, PRO_DATA_SHOWN),
    ];
}
