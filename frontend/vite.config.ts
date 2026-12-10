import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { defineConfig } from 'vite'
import { loadEnv } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const backendEnv = loadEnv(mode, '../backend', '')
  return {
    // HTTPS locally so Xendit can redirect back to the payment result page
    // (their API rejects http:// return URLs). Accept the one-time dev cert warning.
    plugins: [react(), tailwindcss(), basicSsl()],
    resolve: {
      alias: {
        '@': path.resolve(process.cwd(), 'src'),
      },
    },
    server: {
      proxy: {
        '/api': {
          target: `http://127.0.0.1:${process.env.PORT || backendEnv.PORT || '3000'}`,
          changeOrigin: true,
        },
        '/socket.io': {
          target: `http://127.0.0.1:${process.env.PORT || backendEnv.PORT || '3000'}`,
          ws: true,
        },
      },
    },
  }
})
