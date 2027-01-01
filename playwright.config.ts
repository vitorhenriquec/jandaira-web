import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  testMatch: '*.spec.ts',
  // Precisa da API real; tem configuração própria.
  testIgnore: 'journey/**',
  forbidOnly: true,
  reporter: 'list',
  use: {
    baseURL: process.env.JANDAIRA_ENDERECO ?? 'http://localhost:8080',
    locale: 'pt-BR',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
    // Só a resolução do iPhone: o navegador continua sendo o Chromium.
    { name: 'iphone', use: { ...devices['iPhone 15'], browserName: 'chromium' } },
    // 320 px: a menor largura exigida pela WCAG, igual a ampliar a tela em 400%.
    { name: 'width-320', use: { ...devices['Desktop Chrome'], viewport: { width: 320, height: 640 } } },
  ],
})
