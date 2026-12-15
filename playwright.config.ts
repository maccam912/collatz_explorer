import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:5193'

export default defineConfig({
  testDir: './e2e',
  use: { browserName: 'chromium', baseURL },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5193 --strictPort --bypass-lock',
    url: baseURL,
  },
})
