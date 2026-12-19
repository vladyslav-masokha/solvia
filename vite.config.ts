import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 5184, strictPort: true },
  plugins: [react(), tailwind()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'charts',
              test: /node_modules\/(recharts|d3-|victory-|@reduxjs|redux|react-redux|immer|reselect|decimal.js)/,
            },
            { name: 'motion', test: /node_modules\/(framer-motion|motion-)/ },
            {
              name: 'react',
              test: /node_modules\/(react|react-dom|scheduler|react-router|react-router-dom)\//,
            },
            { name: 'schema', test: /node_modules\/zod\// },
          ],
        },
      },
    },
  },
})
