// The first screen of an ad's visitors: what the film promised is already there - its first question with a real
// answer - and its other questions are one tap away. Picked by the link's utm_campaign (a name or the name + "_..."),
// in the ad's language; every other link keeps the plain question box. Drawn by src/app.js openAd.
//
// The answer is a saved one (the same question asked on 2026-12-29: 43 companies, as in the film), so it shows at once
// and costs nothing. Amounts in US$ millions at each statement's own rate, as the app's USD view. Ask it again and
// replace rows + asOf when 2026 annual reports are in (spring 2027).
const AD_SCREENS = [{
    campaign: 'global_en',
    lang: 'en',
    question: 'US semiconductor stocks with 2025 revenue growth above 20%',
    asOf: '2026-12-29',
    // company, 2025 revenue (US$ millions), growth over 2024 (%)
    rows: [
        ['NVIDIA', 215938, 65.5],
        ['TSMC', 122312.7, 31.6],
        ['Broadcom', 63887, 23.9],
        ['Micron', 37378, 48.9],
        ['AMD', 34639, 34.3],
        ['Lam Research', 18435.6, 23.7],
        ['KLA', 12156.2, 23.9],
        ['Marvell Technology', 8194.6, 42.1],
        ['Arm', 4920, 22.8],
        ['Monolithic Power Systems', 2790.5, 26.4],
        ['Advanced Energy Industries', 1798.8, 21.4],
        ['Lumentum Holdings', 1645, 21],
        ['Credo Technology', 1335.1, 205.7],
        ['MACOM', 967.3, 32.6],
        ['Allegro Microsystems', 890.1, 22.8],
        ['Nova', 880.6, 31],
        ['Astera Labs', 852.5, 115.1],
        ['Silicon Laboratories', 784.8, 34.3],
        ['T1 Energy', 755.3, 25572.8],
        ['Rambus', 707.6, 27.1],
        ['Canaan', 529.7, 96.7],
        ['MaxLinear', 467.6, 29.7],
        ['Applied Optoelectronics', 455.7, 82.8],
        ['Vicor', 452.7, 26.1],
        ['TOYO', 427.4, 141.5],
        ['Ambarella', 390.7, 37.2],
        ['SiTime', 326.7, 61.2],
        ['nLIGHT', 261.3, 31.6],
        ['PDF Solutions', 219, 22],
        ['Netlist', 188.6, 28.2],
        ['Tigo Energy', 103.5, 91.7],
        ['FTC Solar', 99.7, 110.5],
        ['Arteris', 70.6, 22.3],
        ['Valens Semiconductor', 70.6, 22.1],
        ['SemiLEDs', 43, 729.8],
        ['Blaize Holdings', 38.6, 2386],
        ['GSI Technology', 25.1, 22.4],
        ['ASP Isotopes', 23.8, 475.5],
        ['SEALSQ', 18.3, 66.2],
        ['Mobix Labs', 9.9, 53.9],
        ['Energous', 5.6, 633.1],
        ['Aeluma', 4.7, 407.6],
        ['Arbe Robotics', 1, 33.6],
    ],
    tries: [
        { icon: 'fa-chart-line', question: 'US stocks forming a cup and handle right now' },
        { icon: 'fa-user-tie', question: 'US stocks with cluster insider buying in the last 3 months' },
    ],
}];

export function adScreenFor(campaign, lang) {
    return AD_SCREENS.find(ad => ad.lang === lang && (campaign === ad.campaign || campaign?.startsWith(ad.campaign + '_'))) ?? null;
}
