import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  forbidOnly: true,
  reporter: 'list',
  use: {
    baseURL: process.env.JANDAIRA_ENDERECO ?? 'http://localhost:8080',
    locale: 'pt-BR',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
    // 320 px: a menor largura exigida pela WCAG, igual a ampliar a tela em 400%.
    { name: 'width-320', use: { ...devices['Desktop Chrome'], viewport: { width: 320, height: 640 } } },
  ],
})
