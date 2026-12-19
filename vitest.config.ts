import { defineConfig } from 'vitest/config'

// Os testes no navegador, em tests/*.spec.ts, são do Playwright.
export default defineConfig({ test: { include: ['tests/unit/**/*.test.{ts,tsx}'] } })
