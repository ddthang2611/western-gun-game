import fs from 'fs'
import path from 'path'
import react from '@vitejs/plugin-react'
import { createLogger, defineConfig, type Plugin } from 'vite'

function copyPublicWithoutAssetsSymlink(): Plugin {
  return {
    name: 'copy-public-without-assets-symlink',
    closeBundle() {
      const publicDir = path.resolve(import.meta.dirname, './public')
      const outDir = path.resolve(import.meta.dirname, './dist')
      if (!fs.existsSync(publicDir) || !fs.existsSync(outDir)) return
      for (const entry of fs.readdirSync(publicDir)) {
        if (entry === 'assets') continue
        const src = path.join(publicDir, entry)
        const dst = path.join(outDir, entry)
        fs.cpSync(src, dst, { recursive: true, force: true })
      }
    },
  }
}

const logger = createLogger()
const originalLoggerError = logger.error.bind(logger)
logger.error = (msg, options) => {
  const errCode = (options?.error as (Error & { code?: string }) | undefined)?.code
  if (
    typeof msg === 'string' &&
    msg.includes('ws proxy') &&
    (errCode === 'ECONNRESET' || errCode === 'EPIPE')
  ) {
    return
  }
  originalLoggerError(msg, options)
}

// https://vite.dev/config/
export default defineConfig({
  customLogger: logger,
  plugins: [react(), copyPublicWithoutAssetsSymlink()],
  define: {
    __FORCE_PLATFORM__: JSON.stringify(process.env.VITE_TARGET || ''),
  },
  build: {
    assetsDir: 'bundle',
    copyPublicDir: false,
    sourcemap: false,
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
      '@core': path.resolve(import.meta.dirname, './src/core'),
      '@shared-ui': path.resolve(import.meta.dirname, './src/shared-ui'),
      '@desktop': path.resolve(import.meta.dirname, './src/platforms/desktop'),
      '@mobile': path.resolve(import.meta.dirname, './src/platforms/mobile'),
      '@shared': path.resolve(import.meta.dirname, '../shared'),
      '@data': path.resolve(import.meta.dirname, '../data'),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    fs: {
      allow: ['..'],
    },
    proxy: {
      '/api': 'http://localhost:2611',
      '/ws': {
        target: 'ws://localhost:2611',
        ws: true,
        configure: (proxy) => {
          const ignoreResetError = (err: Error & { code?: string }) => {
            if (err?.code === 'EPIPE' || err?.code === 'ECONNRESET') {
              return;
            }
            console.error('[vite] ws proxy error:', err);
          };
          proxy.on('error', ignoreResetError);
          proxy.on('proxyReqWs', (_proxyReq, _req, socket) => {
            socket.on('error', ignoreResetError);
          });
        },
      },
      '/assets': 'http://localhost:2611',
    },
  },
})
