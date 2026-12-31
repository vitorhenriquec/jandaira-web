import { type BrowserContext, expect, type Page, test } from '@playwright/test'
import { newEmail, readSessionCode, signUp } from '../support/realAccount'
import { OPEN_PAGE_MARK } from '../support/simulatedApi'

const ELEVEN_MINUTES_IN_MS = 11 * 60_000

const brand = (page: Page) => page.getByRole('banner').getByRole('link', { name: /^Jandaira/ })
const createAccountLink = (page: Page) => page.getByRole('banner').getByRole('link', { name: 'Criar conta' })

/** Ana cria a conta e fecha a página sem sair. Onze minutos depois, só o cookie continua no navegador. */
async function forgetToSignOut(page: Page, context: BrowserContext): Promise<string> {
  await signUp(page, 'Ana Souza', newEmail())
  await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()
  await page.evaluate(() => navigator.serviceWorker.ready)
  const code = await readSessionCode(context)
  await page.close()
  // Uma página da mesma origem que não tem o site: ela não renova a marca.
  const tab = await context.newPage()
  await tab.goto('/icon.svg')
  await tab.evaluate(([key, savedAt]) => localStorage.setItem(key, savedAt), [
    OPEN_PAGE_MARK,
    `${Date.now() - ELEVEN_MINUTES_IN_MS}`,
  ] as const)
  await tab.close()
  return code
}

async function openTab(context: BrowserContext, path: string): Promise<Page> {
  const tab = await context.newPage()
  await tab.goto(path)
  return tab
}

async function expectAskedToSignIn(page: Page) {
  await expect(page).toHaveURL('/entrar?voltar=%2Fminhas-aulas')
  await expect(page.getByText('Entre de novo para continuar.')).toBeVisible()
  await expect(page.locator('body')).not.toContainText('Ana')
}

/** Espera a API encerrar a sessão, o que apaga o cookie, e tenta usar o código antigo. */
async function expectOldCodeRefused(page: Page, context: BrowserContext, code: string) {
  await expect.poll(() => context.cookies()).toEqual([])
  const { hostname: domain } = new URL(page.url())
  const cookie = { name: '__Host-jandaira-session', value: code, domain, path: '/', secure: true, httpOnly: true }
  await context.addCookies([{ ...cookie, sameSite: 'Lax' }])
  expect((await context.cookies()).map(({ value }) => value)).toEqual([code])
  expect(await page.evaluate(async () => (await fetch('/api/v1/session')).status)).toBe(204)
}

test('11 minutes after Ana closes the page, the account is closed and the old code opens nothing', async ({
  page,
  context,
}) => {
  const code = await forgetToSignOut(page, context)
  const late = await openTab(context, '/minhas-aulas')
  await expectAskedToSignIn(late)
  await expectOldCodeRefused(late, context, code)
})

const waysBack: [string, (page: Page, context: BrowserContext) => Promise<void>][] = [
  [
    'reloading',
    async (page) => {
      await page.reload()
      await expectAskedToSignIn(page)
    },
  ],
  [
    'touching the name Jandaira',
    async (page) => {
      await brand(page).click()
      await expect(page).toHaveURL('/')
      await expect(createAccountLink(page)).toBeVisible()
    },
  ],
  ['opening another tab', async (_, context) => expectAskedToSignIn(await openTab(context, '/minhas-aulas'))],
]

for (const [name, comeBack] of waysBack) {
  test(`without internet the account does not show, and ${name} after it is back does not open it`, async ({
    page,
    context,
  }) => {
    const code = await forgetToSignOut(page, context)
    await context.setOffline(true)
    const late = await openTab(context, '/minhas-aulas')
    await expectAskedToSignIn(late)
    // A API ainda não sabe: o cookie continua no navegador.
    expect(await readSessionCode(context)).toBe(code)

    await context.setOffline(false)
    await comeBack(late, context)
    await expect(late.locator('body')).not.toContainText('Ana')
    await expectOldCodeRefused(late, context, code)
  })
}

test('without internet, touching the name in the home page after it is back closes the old session', async ({
  page,
  context,
}) => {
  const code = await forgetToSignOut(page, context)
  await context.setOffline(true)
  const home = await openTab(context, '/')
  await expect(createAccountLink(home)).toBeVisible()
  await context.setOffline(false)
  await brand(home).click()
  await expectOldCodeRefused(home, context, code)
  await expect(createAccountLink(home)).toBeVisible()
})
