# OllarAI Landing Page

AI-native investment research platform landing page built with Vite and Tailwind CSS.

## 🚀 Quick Start

### Development

```bash
npm install
npm run dev
```

The dev server will start at `http://localhost:5173` with hot module replacement.

### Production Build

```bash
# Build main site
npm run build

# Build with locale pages (en/, ja/)
npm run build:all
```

The optimized files will be in `dist/`:
```
dist/
├── index.html              # Main page (Korean)
├── en/
│   └── index.html          # English page with locale-specific OG tags
├── ja/
│   └── index.html          # Japanese page with locale-specific OG tags
└── assets/
    ├── index-[hash].js     # Bundled JavaScript (minified)
    └── index-[hash].css    # Bundled CSS (minified)
```

## 📦 Project Structure

```
.
├── index.html              # Main HTML template
├── src/
│   ├── main.js            # JavaScript entry point
│   └── style.css          # Tailwind CSS + custom styles
├── fonts/                 # Custom fonts
├── og/                    # Open Graph images
├── build-locale-pages.js  # Generates locale-specific pages
├── vite.config.js         # Vite configuration
└── tailwind.config.js     # Tailwind configuration
```

## 🌐 Localization

The build process generates three versions:
- `/` - Korean (default)
- `/en/` - English
- `/ja/` - Japanese

Each locale page has:
- Language-specific Open Graph tags for social sharing
- `<base href="/">` for correct asset paths
- Shared optimized CSS/JS bundles

## 🔗 Ad links and events

A link can open the app with a question typed in. It waits in the box; the visitor sends it.

```
https://ollarai.com/app/?lang=ko&q=<question, URL-encoded>&utm_source=youtube&utm_medium=video&utm_campaign=<name>
```

- `utm_campaign`: letters, digits, `_` and `-`, up to 64. It goes to the API with the first question asked (`campaign`), and is counted there by `campaign_report.py`.
- `/?q=...` works too (sent on to `/app/`). The question survives signing in in the same tab (`src/beta/link.js`).

An ad can have its own first screen (`src/beta/adScreens.js`): a guest coming with its `utm_campaign` and language sees the ad's question already answered and its other questions as buttons that ask on the tap. So far `global_en` (also `global_en_<anything>`), English.

Google Analytics events (`src/track.js`): `link_open`, `ad_show_all`, `question_asked`, `question_answered`, `guest_limit`, `sign_up`, `begin_checkout`, `purchase`. Their parameters are `link_campaign`, `question_source`, `visitor`, `has_rows`. Never send question text, an email or an account id: the privacy policy covers website statistics only.

## 🖼️ Link previews (Open Graph)

- Landing page: its own tags in `index.html` (`/en/`, `/ja/`: `build-locale-pages.js`).
- Every other page: `og-tags.js` (Vite plugin) writes them at build time from the page's `<title>`, description and language.
- A shared conversation (`/app/?s=<token>`): `cloudfront/locale-redirect.js` sends preview crawlers to the API's `GET /shared/<token>/preview` (the question as the title, the answer's summary or first rows as the description). Deploy the API first, then publish the function. Check with:

```bash
curl -A "facebookexternalhit/1.1; kakaotalk-scrap/1.0" "https://ollarai.com/app/?s=<token>"
```

Messengers keep a preview they have fetched: clear KakaoTalk's in Kakao Developers > 도구 > 공유 디버거.

## 🔧 Configuration

### Vite (`vite.config.js`)
- Output directory: `dist/`
- Asset naming with cache-busting hashes
- Auto-open browser in dev mode

### Tailwind (`tailwind.config.js`)
- Scans `index.html` and `src/**/*` for classes
- Build-time purge for optimal bundle size

### PostCSS (`postcss.config.js`)
- Tailwind CSS processing
- Autoprefixer for browser compatibility

## 📝 License

ISC
