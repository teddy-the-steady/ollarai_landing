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

// Share-price / chart / market-value examples (the Pro chips until 2026-12-20, when every feature became free).
// They read licensed sources, which the license gate shows everyone only once "DataSourceLicenses" opens them
// (ollarai_backend price_redaction.LICENSED_TABLES); a closed source's question is told as coming soon, so these
// show only while /examples' open_sources has MARKET_SOURCES (FLOW_SOURCES for the flow list). Taken from the
// backend's sets (pipeline_test_logs/ai_beta/newdata: slang / quant / quant2 / chart / mholdout / patterns /
// patterns_sequence), and kept only when asked live twice on the price preview as the test account (2026-11-25)
// came back with rows that answer the question, no notice and no time-out - a pattern set "passes" in the
// backend's runs on 0 rows too, which shows the user "couldn't find any". Dropped then: 상따 / 점상 (the
// slang went unread), MACD golden cross (read as the moving-average one), single-company patterns
// (네이버 쌍바닥), bullish engulfing / bull flag on one market (often none that day), 원형 바닥 + 신고가,
// a 5% gap down on NYSE (timed out), and ones that failed one of the two runs. A chip has to read at a
// glance: short, no explanation in brackets, and no clipped slang (맥디 골크) - investor terms like
// 장대양봉 / 상한가 / 동전주 are fine. Listed with the kinds taking turns so the two shown together mostly differ.
// Chart questions added 2026-12-03 from the backend's chart_holdout10 / chart_holdout11 turns labelled right
// (with rows, no notice): RSI / Bollinger, weekly MACD, prior-high breakout + growth / PER, how far after a pattern.
// All asked live twice again 2026-12-17, replacements 2-3 times. Reworded or dropped: PER / PBR against the US
// semiconductor average (the average came back empty on some runs), 3 years of growth + prior high + PER (two of
// the conditions ignored), 소형주 without a size, semiconductor head and shoulders (0 / 1 / 110 rows), patterns
// "right now" or on 1-3 days with 0-1 rows. Asked again on the public path after every source opened (2026-12-21,
// 118 chips, all with rows): a pattern screen naming no period read two years of events (the old path's 20-session
// default went with it), so three now name the window; dropped prior high + profit growth + PER (every year's
// breakouts and fiscal years, a company listed twice; 0 rows with the window) and semiconductor inverse head and
// shoulders in Japanese (半導体 read as Samsung's industry).
const MARKET_QUESTIONS = {
    ko: [
        '오늘 장대양봉 나온 나스닥 종목 거래량 상위 5개',
        '테슬라 20일선 이격도 몇 %야?',
        '지금 역헤드앤숄더 만들고 있는 코스피 종목',
        '오늘 MACD 데드크로스 난 미국 종목 중 시가총액 상위 5개',
        '오늘 52주 신저가 찍은 나스닥 종목 시가총액 상위 5개',
        '삼각수렴 패턴 후에 주가는 보통 어디까지 올라갔어?',
        'PBR 1배 미만에 ROE 10% 넘는 코스피 기업 시총 순으로 5개',
        '지금 컵앤핸들 만들고 있는 나스닥 종목',
        '반도체 주식 중 최근 20거래일 안에 전고점 돌파한 거 있어?',
        '주가 1만원 이하 코스피 종목 중 최근 일주일 상승률 상위 5개',
        '테슬라 시총이 2025년 매출의 몇 배인지 알려줘',
        '삼성전자 주봉 MACD 신호 어떻게 돼?',
        '최근 20거래일 안에 쌍바닥 돌파한 코스피 종목',
        '아마존 주가가 지금 52주 최고가 대비 몇 %나 아래에 있어?',
        '최근에 망치형, 도지, 장악형 중에 어떤 캔들이 가장 많이 보여?',
        '코스피 종목 중 최근 고점과 저점을 모두 높이고 있는 종목 몇 개야?',
        '삼중바닥 찍고 장대양봉 나온 국내 상장 종목',
        '어제 코스피 거래대금 상위 5개',
        '코스닥에서 최근 5거래일 연속 오른 종목 거래량 상위 5개',
        '미국 시총 상위 30개 기업 중 최근 6개월 주가 수익률이 가장 나쁜 5개',
        '최근 20거래일 안에 원형 바닥 패턴 나온 주식 있어?',
        '시총 3000억 이하 코스닥 종목 중 최근 일주일 30% 넘게 급등한 종목',
        '최근 6개월 동안 주가가 2배 이상 오른 나스닥 종목',
        '한국항공우주 지금 RSI랑 볼린저밴드 어떻게 보여?',
        '오늘 52주 신고가를 돌파하면서 거래량이 20일 평균의 3배 이상인 종목',
        '52주 최고가 대비 반토막 난 나스닥 종목 몇 개야?',
        '최근 한달동안 거래량이 3배이상 터졌는데 주가는 3% 미만 상승한 종목 찾아줘',
        '최근 10거래일 안에 박스권 돌파한 나스닥 종목',
        '나스닥 동전주 중 오늘 거래량 상위 5개',
        '연속 상승 중인 주식 중 거래량 많은 순으로 10개',
        '오늘 5일선이 20일선을 골든크로스한 뉴욕증권거래소 종목 거래량 상위 5개',
        '어제 상한가 간 종목 알려줘',
        '가짜 돌파 패턴 보이는 코스피 종목',
        '어제 3% 이상 갭상승으로 시작한 코스닥 종목 거래대금 순으로 5개',
        '최근 5거래일 V자 반등 나온 미국 상장 종목',
        '마이크로소프트 주가가 50일 이동평균선보다 몇 % 위(아래)에 있어?',
    ],
    en: [
        'Which Korean stocks hit the daily limit up on the latest trading day?',
        'KOSDAQ stocks forming a double top right now',
        'KOSPI stocks with an inverse head and shoulders in the last 20 trading days',
        'Nasdaq stocks with a MACD bullish crossover in the last 3 trading days, top 5 by volume',
        'Top 10 Nasdaq stocks by 3-month return',
        'Are gaps up or down more common lately?',
        'US companies with P/B under 3 and ROE above 20%: top 5 by 6-month stock return',
        'Korean-listed stocks forming a bull flag right now',
        'Stocks that broke out to a new 52-week high today on volume at least 3x their 20-day average',
        'What are the 5 largest US companies by market cap?',
        'How many Nasdaq stocks are making higher highs and higher lows?',
        'KOSDAQ stocks forming a head and shoulders right now',
        'Screen semiconductor stocks for moving average alignment on the daily chart',
        "Apple's market cap is how many times its 2025 net income?",
        'KOSPI stocks with a false breakout in the last 20 trading days',
        'US-listed stocks that broke out of a Darvas box in the last 10 trading days',
        'Stocks whose trading volume tripled over the last month while the share price rose less than 3%',
        "Today's KOSPI stocks with long upper shadows, top 5 by shadow length",
    ],
    ja: [
        '今日大陽線が出たナスダック銘柄、出来高上位5',
        '今三尊を形成中の韓国上場の銘柄',
        '週足でカップウィズハンドルを形成中の米国上場の銘柄',
        'マイクロソフトのPER、PBR、ROEを教えて',
        '今カップウィズハンドルを形成中のナスダックの銘柄',
        '直近3営業日でMACDがシグナルを上抜けたナスダック銘柄、出来高上位5',
        '2025年の営業利益率が30%以上の米国企業、時価総額上位5社',
        '直近5営業日でトリプルボトムを上抜けした米国上場の銘柄',
        '直近5営業日でフラッグを上抜けした韓国上場の銘柄',
        'PBR1倍割れでROE10%以上の韓国企業、時価総額上位5社',
        '今日上髭が長くついたKOSPI銘柄、髭が長い順に5つ',
        'フラッグを付けた後に52週高値を更新したKOSDAQの銘柄',
        '今ダブルトップを形成中の韓国上場の銘柄',
    ],
};

// Investor flows / short selling (KRX), short interest, insider trades (Form 4), 13F (financialdata.net):
// taken from the backend's newdata/flows and newdata/us_ownership sets (passed 2026-12-02) and flow_holdout1
// turns labelled right. Korean short *balance* is left out: KRX doesn't send it, so it's answered with a
// not-provided notice. Kinds take turns (KR flows / short / insider / 13F).
const FLOW_QUESTIONS = {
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
        '캐시 우드 아크 보유 종목 top 5',
        '최근 5일 거래대금 대비 외국인 순매수 비율이 높은 종목 5개',
        '공매도 잔고 증가율이 가장 큰 미국 종목 5개',
        '삼성전자 투자자별 매매동향',
        '연기금이 한 달 순매수한 종목 중 PBR 1배 미만이고 ROE 10% 넘는 곳',
        '국민연금이 보유한 미국 주식 상위 5개',
        '외국인 순매수 릴레이가 가장 긴 종목은 뭐야?',
    ],
    en: [
        'Top 10 Korean stocks by foreign net buying over the last 5 trading days',
        'Top 10 most shorted US stocks by short interest percent of shares',
        'Top 10 US companies by insider buying in the last 3 months',
        'Top 10 holdings of Berkshire Hathaway',
        'Which 5 KOSPI stocks did retail investors net buy the most over the last 20 trading days?',
        'Tesla short interest trend',
        'Who sold NVIDIA shares among insiders in the last month?',
        'Top 5 institutional holders of Apple',
        'Top 10 KOSDAQ stocks by short selling ratio today',
        'Which 5 US stocks had the biggest percentage increase in short interest?',
        'Stocks with cluster insider buying in the last 3 months, top 5 by buy value',
        "Top 5 US stocks held by Korea's National Pension Service",
        'Samsung Electronics trading by investor type',
        'Which stock has the longest foreign net buying streak?',
    ],
    ja: [
        '直近5営業日の外国人純買い越し上位10銘柄',
        '空売りの買い戻し日数が長い米国株上位5',
        '直近3か月でインサイダーの買いが多い米国企業トップ10',
        'バークシャー・ハサウェイの保有銘柄上位10',
        '空売り比率が20日平均比で最も増えた銘柄5つ',
        'テスラの空売り残高',
        'エヌビディアの機関投資家保有比率',
        'サムスン電子の空売り比率',
        'サムスン電子の投資家別売買動向',
        '韓国国民年金が保有している米国株トップ5',
        '外国人の買い越しが最も長く続いている銘柄は？',
        'キャシー・ウッドのARK保有銘柄トップ5',
    ],
};

const MARKET_SOURCES = ['krx', 'financialdata'];
const FLOW_SOURCES = ['krx_flows', 'krx_short', 'fd_short', 'fd_insider', 'fd_13f'];
const MARKET_SHOWN = 2;
const FLOW_SHOWN = 2;

// One question from each of SHOWN random groups, in group order, then the next NEW_SHOWN of NEW_QUESTIONS
// in turn, then the next MARKET_SHOWN / FLOW_SHOWN market and flow questions in turn while their sources are open
export async function exampleQuestions(lang) {
    const data = await api(`/examples?lang=${lang}`, { auth: false }).catch(() => null);
    const groups = data?.groups || {};
    const open = new Set(data?.open_sources || []);
    const allOpen = sources => sources.every(source => open.has(source));
    const lists = Object.values(groups).filter(questions => questions?.length);
    while (lists.length > SHOWN) lists.splice(Math.floor(Math.random() * lists.length), 1);
    // A chip ends with "?" or no mark: older nights' wordings may still end with "." / "。"
    return [
        ...lists.map(pick).map(question => question.trim().replace(/[.。．]+$/u, '').trimEnd()),
        ...nextInTurn(NEW_QUESTIONS[lang] || NEW_QUESTIONS.en, `ollarai-new-example:${lang}`, NEW_SHOWN),
        ...(allOpen(MARKET_SOURCES)
            ? nextInTurn(MARKET_QUESTIONS[lang] || MARKET_QUESTIONS.en, `ollarai-market-example:${lang}`, MARKET_SHOWN) : []),
        ...(allOpen(FLOW_SOURCES)
            ? nextInTurn(FLOW_QUESTIONS[lang] || FLOW_QUESTIONS.en, `ollarai-flow-example:${lang}`, FLOW_SHOWN) : []),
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
