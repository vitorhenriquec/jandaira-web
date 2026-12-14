import { defineConfig, devices } from '@playwright/test'

/** Jornada com a API real. Roda só na máquina local, com "docker compose run --rm journey". */
export default defineConfig({
  testDir: './tests/journey',
  forbidOnly: true,
  reporter: 'list',
  use: {
    ...devices['Pixel 7'],
    baseURL: process.env.JANDAIRA_ENDERECO ?? 'https://jandaira.localhost',
    locale: 'pt-BR',
    // O certificado é criado pelo próprio Caddy, só para esta máquina.
    ignoreHTTPSErrors: true,
    // Sem isto, o navegador recusa o service worker, e o site não guardaria os arquivos públicos.
    launchOptions: { args: ['--ignore-certificate-errors'] },
  },
})
