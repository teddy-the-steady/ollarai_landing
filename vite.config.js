import { defineConfig, loadEnv } from 'vite'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import ogTags from './og-tags.js'

const root = dirname(fileURLToPath(import.meta.url))

// The beta pages (/login/, /app/) and the Korean checkout (/pricing/) can't work without these,
// so refuse to build a broken bundle.
const REQUIRED_ENV = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_PORTONE_STORE_ID', 'VITE_PORTONE_CHANNEL_KEY']

export default defineConfig(({ command, mode }) => {
  if (command === 'build') {
    const env = loadEnv(mode, root)
    const missing = REQUIRED_ENV.filter(key => !env[key])
    if (missing.length) {
      throw new Error(`Missing ${missing.join(', ')} - copy .env.example to .env.local and fill it in`)
    }
  }

  return {
    plugins: [ogTags(resolve(root, 'index.html'))],
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      rollupOptions: {
        input: {
          main: resolve(root, 'index.html'),
          privacy: resolve(root, 'privacy/index.html'),
          privacyEn: resolve(root, 'en/privacy/index.html'),
          privacyJa: resolve(root, 'ja/privacy/index.html'),
          privacyArchive20261003: resolve(root, 'privacy/2026-10-03/index.html'),
          privacyArchive20261019: resolve(root, 'privacy/2026-10-19/index.html'),
          privacyArchive20261120: resolve(root, 'privacy/2026-11-20/index.html'),
          privacyArchive20261125: resolve(root, 'privacy/2026-11-25/index.html'),
          privacyArchive20261207: resolve(root, 'privacy/2026-12-07/index.html'),
          privacyArchive20261218: resolve(root, 'privacy/2026-12-18/index.html'),
          privacyArchive20261227: resolve(root, 'privacy/2026-12-27/index.html'),
          terms: resolve(root, 'terms/index.html'),
          termsEn: resolve(root, 'en/terms/index.html'),
          termsJa: resolve(root, 'ja/terms/index.html'),
          termsArchive20261019: resolve(root, 'terms/2026-10-19/index.html'),
          termsArchive20261120: resolve(root, 'terms/2026-11-20/index.html'),
          termsArchive20261125: resolve(root, 'terms/2026-11-25/index.html'),
          termsArchive20261207: resolve(root, 'terms/2026-12-07/index.html'),
          termsArchive20261218: resolve(root, 'terms/2026-12-18/index.html'),
          pricing: resolve(root, 'pricing/index.html'),
          pricingEn: resolve(root, 'en/pricing/index.html'),
          pricingJa: resolve(root, 'ja/pricing/index.html'),
          login: resolve(root, 'login/index.html'),
          app: resolve(root, 'app/index.html'),
          account: resolve(root, 'account/index.html'),
          thanks: resolve(root, 'thanks/index.html'),
        },
        output: {
          assetFileNames: 'assets/[name]-[hash][extname]',
          chunkFileNames: 'assets/[name]-[hash].js',
          entryFileNames: 'assets/[name]-[hash].js',
        }
      }
    },
    server: {
      open: true
    }
  }
})
