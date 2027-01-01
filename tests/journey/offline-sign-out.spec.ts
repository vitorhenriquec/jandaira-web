import { type BrowserContext, expect, type Page, test } from '@playwright/test'
import { changeMark, openTab, readPendingSignOut, recordFromTheStart, recordRequests } from '../support/device'
import { expectOldCodeRefused, newEmail, readSessionCode, signIn, signUp } from '../support/realAccount'

const header = (page: Page) => page.getByRole('banner')
const signOutButton = (page: Page) => page.getByRole('button', { name: 'Sair', exact: true })
const signedOutTitle = (page: Page) => page.getByRole('heading', { level: 1, name: 'Você saiu da Jandaira' })
const welcome = (page: Page, name: string) => page.getByText(`Você entrou como ${name}.`)

/** Ana cria a conta, e o aparelho guarda os arquivos públicos, para as páginas abrirem sem internet. */
async function openAccount(page: Page, context: BrowserContext): Promise<string> {
  await signUp(page, 'Ana Souza', newEmail())
  await expect(welcome(page, 'Ana Souza')).toBeVisible()
  await page.evaluate(() => navigator.serviceWorker.ready)
  return readSessionCode(context)
}

/** A internet cai, e Ana sai. A API não fica sabendo: o cookie continua no navegador. */
async function signOutOffline(page: Page, context: BrowserContext, code: string) {
  await context.setOffline(true)
  await signOutButton(page).click()
  await expect(signedOutTitle(page)).toBeFocused()
  await expect(page.locator('body')).not.toContainText('Ana')
  expect(await readPendingSignOut(page)).toBe('yes')
  expect(await readSessionCode(context)).toBe(code)
}

async function expectAskedToSignIn(page: Page) {
  await expect(page).toHaveURL('/entrar?voltar=%2Fminhas-aulas')
  await expect(page.getByText('Entre de novo para continuar.')).toBeVisible()
  await expect(page.locator('body')).not.toContainText('Ana')
}

test('the internet comes back with the page open, and the old session ends by itself', async ({ page, context }) => {
  const code = await openAccount(page, context)
  await signOutOffline(page, context, code)
  await context.setOffline(false)
  await expect.poll(() => readPendingSignOut(page)).toBeNull()
  await expect(signedOutTitle(page)).toBeVisible()
  await expectOldCodeRefused(page, context, code)
})

for (const minutes of [1, 11]) {
  test(`everything is closed, and "Minhas aulas" opened after ${minutes} minutes never shows Ana`, async ({
    page,
    context,
  }) => {
    const code = await openAccount(page, context)
    await signOutOffline(page, context, code)
    // Ainda sem internet, outra aba também não mostra a conta.
    const offlineTab = await openTab(context, '/minhas-aulas')
    await expectAskedToSignIn(offlineTab)
    await offlineTab.close()
    await page.close()
    // Sem nenhuma página com o site, ninguém encerra a sessão quando a internet volta.
    await context.setOffline(false)
    await changeMark(context, minutes)

    const requests = recordRequests(context)
    const late = await context.newPage()
    const readShown = await recordFromTheStart(late)
    await late.goto('/minhas-aulas')
    await expectAskedToSignIn(late)
    expect(await readShown()).not.toContain('Ana')
    expect(requests[0]).toBe('DELETE /api/v1/session')
    await expect.poll(() => readPendingSignOut(late)).toBeNull()
    await expectOldCodeRefused(late, context, code)
  })
}

test('Bia signs in while the old session is still being closed, and her account stays open', async ({
  page,
  context,
}) => {
  const biaEmail = newEmail()
  await signUp(page, 'Bia Lima', biaEmail)
  await expect(welcome(page, 'Bia Lima')).toBeVisible()
  await signOutButton(page).click()
  await expect(signedOutTitle(page)).toBeVisible()
  const code = await openAccount(page, context)
  await signOutOffline(page, context, code)

  const release = await holdSignOuts(context)
  const asked = page.waitForRequest((request) => request.method() === 'DELETE')
  await context.setOffline(false)
  await asked
  const biaTab = await context.newPage()
  const readShown = await recordFromTheStart(biaTab)
  await biaTab.goto('/entrar')
  await signIn(biaTab, biaEmail)
  await expect(biaTab.getByRole('status')).toHaveText('Entrando…')
  release()
  await expect(welcome(biaTab, 'Bia Lima')).toBeVisible()
  expect(await readPendingSignOut(biaTab)).toBeNull()
  await biaTab.reload()
  await expect(welcome(biaTab, 'Bia Lima')).toBeVisible()
  expect(await readShown()).not.toContain('Ana')
  await expect(signedOutTitle(page)).toBeVisible()

  await biaTab.close()
  await context.clearCookies()
  await expectOldCodeRefused(page, context, code)
})

test('without knowing if there is an open account, "Sair" is there, and the session ends when the API is back', async ({
  page,
  context,
}) => {
  const code = await openAccount(page, context)
  await context.setOffline(true)
  await page.goto('/')
  await expect(header(page).getByRole('link')).toHaveText([/^Jandaira/, 'Entrar'])
  await signOutOffline(page, context, code)
  await context.setOffline(false)
  await expect.poll(() => readPendingSignOut(page)).toBeNull()
  await expectOldCodeRefused(page, context, code)
})

/** Segura os encerramentos antes de chegarem à API. */
async function holdSignOuts(context: BrowserContext): Promise<() => void> {
  let release = () => {}
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  await context.route('**/api/v1/session', async (route) => {
    if (route.request().method() === 'DELETE') await released
    await route.continue()
  })
  return release
}
