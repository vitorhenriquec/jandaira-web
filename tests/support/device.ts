import type { BrowserContext, Page } from '@playwright/test'
import { OPEN_PAGE_MARK, PENDING_SIGN_OUT_MARK } from './simulatedApi'

const MINUTE_IN_MS = 60_000

/** Mexe na marca de página aberta por uma página da mesma origem que não tem o site: ela não renova a marca. */
export async function changeMark(context: BrowserContext, minutesAgo: number | null) {
  const tab = await context.newPage()
  await tab.goto('/icon.svg')
  await tab.evaluate(
    ([key, savedAt]) => (savedAt === null ? localStorage.removeItem(key) : localStorage.setItem(key, savedAt)),
    [OPEN_PAGE_MARK, minutesAgo === null ? null : `${Date.now() - minutesAgo * MINUTE_IN_MS}`] as const,
  )
  await tab.close()
}

export const readPendingSignOut = (page: Page) =>
  page.evaluate((key) => localStorage.getItem(key), PENDING_SIGN_OUT_MARK)

/** Anota todo texto que passa pela tela desde que a página começa a abrir, mesmo que por um instante. */
export async function recordFromTheStart(page: Page): Promise<() => Promise<string>> {
  await page.addInitScript(() => {
    const shown: string[] = []
    Object.assign(window, { shown })
    new MutationObserver(() => shown.push(document.body?.innerText ?? '')).observe(document, {
      childList: true,
      characterData: true,
      subtree: true,
    })
  })
  return () => page.evaluate(() => (window as unknown as { shown: string[] }).shown.join('\n'))
}

/** Os pedidos de todas as abas à API, na ordem. */
export function recordRequests(context: BrowserContext): string[] {
  const requests: string[] = []
  context.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (pathname.startsWith('/api/')) requests.push(`${request.method()} ${pathname}`)
  })
  return requests
}

export async function openTab(context: BrowserContext, path: string): Promise<Page> {
  const tab = await context.newPage()
  await tab.goto(path)
  return tab
}
