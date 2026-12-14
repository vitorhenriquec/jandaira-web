import { type BrowserContext, expect, type Page, test } from '@playwright/test'
import { newEmail, signUp } from '../support/realAccount'

const ANOTHER_SITE = 'http://localhost/saude'
const SESSION_COOKIE = '__Host-jandaira-session'

const signOutButton = (page: Page) => page.getByRole('button', { name: 'Sair', exact: true })
const signedOutTitle = (page: Page) => page.getByRole('heading', { level: 1, name: 'Você saiu da Jandaira' })
const createAccountLink = (page: Page) => page.getByRole('banner').getByRole('link', { name: 'Criar conta' })

async function readSessionCode(context: BrowserContext): Promise<string> {
  const cookie = (await context.cookies()).find(({ name }) => name === SESSION_COOKIE)
  if (!cookie) throw new Error('A conta precisa estar aberta')
  return cookie.value
}

/** Tudo o que o site guardou no aparelho, com o conteúdo de cada arquivo do Cache Storage. */
async function readDevice(page: Page) {
  return page.evaluate(async () => {
    const cached: { path: string; content: string }[] = []
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      for (const request of await cache.keys()) {
        const content = (await (await cache.match(request))?.text()) ?? ''
        cached.push({ path: new URL(request.url).pathname, content })
      }
    }
    const databases = (await indexedDB.databases()).map(({ name }) => name)
    const storage = JSON.stringify([document.cookie, { ...localStorage }, { ...sessionStorage }, databases])
    return { storage, cached }
  })
}

test('Ana signs out, and the next person finds nothing about her', async ({ page, context }) => {
  const email = newEmail()
  await signUp(page, 'Ana Souza', email)
  await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()
  await page.evaluate(() => navigator.serviceWorker.ready)
  const sessionCode = await readSessionCode(context)
  const lessonsTab = await context.newPage()
  await lessonsTab.goto('/minhas-aulas')
  await expect(lessonsTab.getByText('Você entrou como Ana Souza.')).toBeVisible()
  const publicTab = await context.newPage()
  await publicTab.goto('/')
  await expect(signOutButton(publicTab)).toBeVisible()

  await signOutButton(page).click()

  await expect(signedOutTitle(page)).toBeFocused()
  await expect(signedOutTitle(lessonsTab)).toBeVisible()
  await expect(createAccountLink(publicTab)).toBeVisible()
  await expect(publicTab).toHaveURL('/')
  expect(await context.cookies()).toEqual([])

  const { storage, cached } = await readDevice(page)
  expect(cached.length).toBeGreaterThan(0)
  expect(cached.filter(({ path }) => path.startsWith('/api/'))).toEqual([])
  const everything = storage + JSON.stringify(cached)
  for (const secret of ['Ana Souza', email, sessionCode]) expect(everything).not.toContain(secret)

  await page.goto(ANOTHER_SITE)
  await page.goBack()
  await expect(signedOutTitle(page)).toBeVisible()
  await lessonsTab.goto('/minhas-aulas')
  await expect(lessonsTab).toHaveURL('/')

  await signUp(page, 'Bia Lima', newEmail())
  await expect(page.getByText('Você entrou como Bia Lima.')).toBeVisible()
  for (const tab of [page, lessonsTab, publicTab]) await expect(tab.locator('body')).not.toContainText('Ana')
})

test('the closed session code opens nothing, and another browser stays open', async ({ page, context, browser }) => {
  const anotherBrowser = await browser.newContext()
  const anotherPage = await anotherBrowser.newPage()
  await signUp(anotherPage, 'Bia Lima', newEmail())
  await expect(anotherPage.getByText('Você entrou como Bia Lima.')).toBeVisible()
  await signUp(page, 'Ana Souza', newEmail())
  await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()
  const [cookie] = await context.cookies()
  if (!cookie) throw new Error('A conta precisa estar aberta')

  await signOutButton(page).click()
  await expect(signedOutTitle(page)).toBeVisible()

  await context.addCookies([cookie])
  expect(await page.evaluate(async () => (await fetch('/api/v1/session')).status)).toBe(204)
  await anotherPage.reload()
  await expect(anotherPage.getByText('Você entrou como Bia Lima.')).toBeVisible()
  await anotherBrowser.close()
})

test('the API refuses a sign-out without the CSRF protection', async ({ page }) => {
  await signUp(page, 'Ana Souza', newEmail())
  await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()
  const status = await page.evaluate(async () => (await fetch('/api/v1/session', { method: 'DELETE' })).status)
  expect(status).toBe(403)
  await page.reload()
  await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()
})

test('"back" from another site does not show the account in the page that was frozen', async ({
  playwright,
  contextOptions,
}) => {
  // O Playwright desliga o bfcache, e só o Chromium completo o tem. Aqui ele fica ligado, como no navegador da pessoa.
  const browser = await playwright.chromium.launch({
    channel: 'chromium',
    ignoreDefaultArgs: ['--disable-back-forward-cache'],
  })
  const context = await browser.newContext(contextOptions)
  const page = await context.newPage()
  await signUp(page, 'Ana Souza', newEmail())
  await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()
  await recordWhatComesBack(page)
  await page.goto(ANOTHER_SITE)

  // Sem tocar em "Sair": o aviso entre abas faria o navegador descartar a página congelada.
  const otherTab = await context.newPage()
  await otherTab.goto('/minhas-aulas')
  await otherTab.evaluate(() =>
    fetch('/api/v1/session', { method: 'DELETE', headers: { 'X-Jandaira-Request': '1' } }),
  )
  // O goBack do Playwright não termina quando a página volta do bfcache.
  await page.evaluate(() => history.back())

  await expect(page).toHaveURL('/')
  await expect(createAccountLink(page)).toBeVisible()
  const shown = await page.evaluate(() => (window as unknown as { shown?: string[] }).shown)
  expect(shown?.[0], 'a página precisa voltar congelada, e não abrir de novo').toContain('Abrindo…')
  expect(shown?.join('\n')).not.toMatch(/Ana|Minhas aulas/)
  await browser.close()
})

/** Anota o texto da tela no instante em que a página volta e a cada mudança depois disso. */
async function recordWhatComesBack(page: Page) {
  await page.evaluate(() => {
    const shown: string[] = []
    const record = () => shown.push(document.body.innerText)
    Object.assign(window, { shown })
    window.addEventListener('pageshow', () => {
      record()
      new MutationObserver(record).observe(document.body, { childList: true, characterData: true, subtree: true })
    })
  })
}
