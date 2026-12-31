import { type BrowserContext, expect, type Page, type Route, test } from '@playwright/test'
import { changeMark, openTab, readPendingSignOut, recordFromTheStart, recordRequests } from './support/device'
import { onlyTheTwoMarks, SimulatedApi } from './support/simulatedApi'

const PASSWORD = 'Bola#73fim'
const SIGN_IN_AGAIN = 'Entre de novo para continuar.'
const MINUTE = 60_000
// O que a pessoa pode pedir com a saída pendente: encerrar, entrar e criar conta.
const ALLOWED = /^((DELETE|POST) \/api\/v1\/session|POST \/api\/v1\/accounts)$/

const header = (page: Page) => page.getByRole('banner')
const title = (page: Page) => page.getByRole('heading', { level: 1 })
const welcome = (page: Page, name = 'Ana Souza') => page.getByText(`Você entrou como ${name}.`)
const signOutButton = (page: Page) => page.getByRole('button', { name: 'Sair', exact: true })
const signOutStatus = (page: Page) => page.getByRole('status').filter({ hasText: 'Saindo…' })
const signInLink = (page: Page) => page.getByRole('main').getByRole('link', { name: 'Entrar' })

// Com o service worker ativo, alguns pedidos não passariam pela API simulada.
test.use({ serviceWorkers: 'block' })

let api: SimulatedApi

test.beforeEach(async ({ context }) => {
  api = await SimulatedApi.start(context, { hasRecentMark: false })
  api.registerAccount('ana@exemplo.com', PASSWORD, 'Ana Souza')
  api.registerAccount('bia@exemplo.com', PASSWORD, 'Bia Lima')
  api.openAccount('Ana Souza')
  await changeMark(context, 0)
})

async function openMyLessons(page: Page) {
  await page.goto('/minhas-aulas')
  await expect(welcome(page)).toBeVisible()
}

async function expectSignedOut(page: Page) {
  await expect(page).toHaveURL('/voce-saiu')
  await expect(title(page)).toHaveText('Você saiu da Jandaira')
  await expectVisitorHeader(page)
}

async function expectVisitorHeader(page: Page) {
  await expect(header(page).getByRole('link')).toHaveText([/^Jandaira/, 'Entrar', 'Criar conta'])
  await expect(signOutButton(page)).toHaveCount(0)
  await expect(page.locator('body')).not.toContainText(/Ana|ana@exemplo\.com/)
}

async function expectAskedToSignIn(page: Page) {
  await expect(page).toHaveURL('/entrar?voltar=%2Fminhas-aulas')
  await expect(page.getByText(SIGN_IN_AGAIN)).toBeVisible()
  await expect(page.locator('body')).not.toContainText('Ana')
}

async function signIn(page: Page, email: string) {
  await page.getByLabel('Seu e-mail').fill(email)
  await page.getByLabel('Sua senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
}

async function createAccount(page: Page) {
  await page.getByLabel('Seu nome').fill('Ana Souza')
  await page.getByLabel('Seu e-mail').fill('nova@exemplo.com')
  await page.getByLabel('Crie uma senha').fill(PASSWORD)
  await page.getByLabel('Escreva a senha de novo').fill(PASSWORD)
  await page.getByRole('button', { name: 'Criar conta' }).click()
}

/**
 * Só a API fica sem resposta: sem service worker, o modo sem internet do Playwright não deixaria outra página abrir.
 * As jornadas usam o modo sem internet de verdade.
 */
const loseInternet = (context: BrowserContext) => context.route('**/api/**', abortOffline)
const abortOffline = (route: Route) => route.abort('internetdisconnected')

/** A conexão volta, e o navegador avisa todas as páginas. */
async function recoverInternet(context: BrowserContext) {
  await context.unroute('**/api/**', abortOffline)
  await Promise.all(context.pages().map((page) => page.evaluate(() => window.dispatchEvent(new Event('online')))))
}

/** Ana entra, a internet cai, e ela sai. */
async function signOutOffline(page: Page) {
  await openMyLessons(page)
  await loseInternet(page.context())
  await signOutButton(page).click()
  await expectSignedOut(page)
}

/** Os encerramentos que a API confirmou, em todas as abas. */
function recordClosings(context: BrowserContext): string[] {
  const closings: string[] = []
  context.on('response', (response) => {
    if (response.request().method() === 'DELETE' && response.status() === 204) closings.push(response.url())
  })
  return closings
}

/** O que a API responde a quem ainda tem o cookie: 204 é "nenhuma conta aberta". */
const askSession = (page: Page) => page.evaluate(async () => (await fetch('/api/v1/session')).status)

const letTheTabSettle = (page: Page) => page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 300)))

async function expectClosed(page: Page) {
  await expect.poll(() => readPendingSignOut(page)).toBeNull()
  expect(await askSession(page)).toBe(204)
}

test.describe('E01-REQ-11: "Sair" closes the account without an answer', () => {
  for (const path of ['/', '/minhas-aulas', '/administracao/usuarios']) {
    test(`without internet, in "${path}"`, async ({ page }) => {
      if (path.startsWith('/administracao')) api.openAccount('Ana Souza', 'ana', { administrator: true })
      await page.goto(path)
      await expect(signOutButton(page)).toBeVisible()
      await api.setOffline(true)
      await signOutButton(page).click()
      await expectSignedOut(page)
      await expect(title(page)).toBeFocused()
      await expect(page.getByRole('alert')).toHaveCount(0)
      expect(await readPendingSignOut(page)).toBe('yes')
    })
  }

  test('with the API down', async ({ page }) => {
    await openMyLessons(page)
    api.goDown()
    await signOutButton(page).click()
    await expectSignedOut(page)
    expect(await readPendingSignOut(page)).toBe('yes')
    expect(api.receivedSignOuts[0]).toHaveProperty('x-jandaira-request')
  })

  test('with an API that never answers, after 20 seconds', async ({ page }) => {
    await page.clock.install()
    api.neverAnswerSignOuts()
    await openMyLessons(page)
    await signOutButton(page).click()
    await expect(signOutStatus(page)).toBeVisible()
    await expect.poll(() => api.receivedSignOuts.length).toBe(1)
    await page.clock.runFor(19_000)
    await expect(page).toHaveURL('/minhas-aulas')
    await page.clock.runFor(1_000)
    await expectSignedOut(page)
    expect(await readPendingSignOut(page)).toBe('yes')
  })

  test('when the answer is lost, and the next try removes the mark', async ({ page }) => {
    const errors: Error[] = []
    page.on('pageerror', (error) => errors.push(error))
    await openMyLessons(page)
    api.loseSignOutAnswers()
    await signOutButton(page).click()
    await expectSignedOut(page)
    expect(await readPendingSignOut(page)).toBe('yes')
    api.answerSignOuts()
    await signInLink(page).click()
    await expect.poll(() => readPendingSignOut(page)).toBeNull()
    expect(errors).toEqual([])
  })

  test('when the page is closed during "Saindo…"', async ({ page, context }) => {
    await openMyLessons(page)
    api.neverAnswerSignOuts()
    await signOutButton(page).click()
    await expect(signOutStatus(page)).toBeVisible()
    await page.close()

    const requests = recordRequests(context)
    const release = api.holdSignOuts()
    const late = await context.newPage()
    const readShown = await recordFromTheStart(late)
    await late.goto('/minhas-aulas')
    await expect.poll(() => requests).toEqual(['DELETE /api/v1/session'])
    await letTheTabSettle(late)
    await expect(late.getByRole('main')).toHaveText('Abrindo…')
    expect(requests).toEqual(['DELETE /api/v1/session'])
    release()
    await expectAskedToSignIn(late)
    expect(await readShown()).not.toContain('Ana')
    await expectClosed(late)
  })

  test('when the page is closed during "Saindo…", the other tabs close right away', async ({ page, context }) => {
    const lessons = await openTab(context, '/minhas-aulas')
    await expect(welcome(lessons)).toBeVisible()
    await openMyLessons(page)
    api.neverAnswerSignOuts()
    await signOutButton(page).click()
    await expect(signOutStatus(page)).toBeVisible()
    await expect(welcome(lessons)).toBeVisible()
    await page.close()
    await expectSignedOut(lessons)
    expect(await readPendingSignOut(lessons)).toBe('yes')
  })

  test('the other tabs close as they do with internet', async ({ page, context }) => {
    const lessons = await openTab(context, '/minhas-aulas')
    const home = await openTab(context, '/')
    await expect(welcome(lessons)).toBeVisible()
    await expect(signOutButton(home)).toBeVisible()
    await signOutOffline(page)
    await expectSignedOut(lessons)
    await expectVisitorHeader(home)
    await expect(home).toHaveURL('/')
  })

  test('an answer that arrives after the tab forgot the account does not take her out of "Entrar"', async ({
    page,
    context,
  }) => {
    await openMyLessons(page)
    const release = api.holdSignOuts()
    await signOutButton(page).click()
    await expect(signOutStatus(page)).toBeVisible()
    // Outra aba descobre antes que a sessão acabou.
    const otherTab = await openTab(context, '/icon.svg')
    await otherTab.evaluate(() => new BroadcastChannel('jandaira-session').postMessage('session-ended'))
    await expectSignedOut(page)
    await signInLink(page).click()
    await page.getByLabel('Seu e-mail').fill('bia@exemplo.com')
    release()
    await expect.poll(() => readPendingSignOut(page)).toBeNull()
    await letTheTabSettle(page)
    await expect(page).toHaveURL('/entrar')
    await expect(page.getByLabel('Seu e-mail')).toHaveValue('bia@exemplo.com')
  })
})

test.describe('AD-26: what stays in the device', () => {
  test('only the two marks, without anything about the person or the session', async ({ page, context }) => {
    await signOutOffline(page)
    const stored = await page.evaluate(async () => ({
      cookies: document.cookie,
      local: { ...localStorage },
      session: Object.keys(sessionStorage).filter((key) => !key.startsWith('react-router')),
      everything: JSON.stringify({ ...sessionStorage }),
      databases: (await indexedDB.databases()).map(({ name }) => name),
      caches: await caches.keys(),
    }))
    expect(stored.local).toEqual(onlyTheTwoMarks)
    expect(stored).toMatchObject({ cookies: '', session: [], databases: [], caches: [] })
    expect(stored.everything).not.toContain('Ana')
    expect(await context.cookies()).toEqual([])
  })
})

test.describe('E01-REQ-11: while the sign-out is pending', () => {
  test('no tab asks or shows anything about the account', async ({ page, context }) => {
    await page.goto('/')
    await header(page).getByRole('link', { name: 'Minhas aulas' }).click()
    await expect(welcome(page)).toBeVisible()
    const publicTab = await openTab(context, '/minhas-aulas')
    await expect(welcome(publicTab)).toBeVisible()
    const read = publicTab.waitForResponse('**/api/v1/session')
    await header(publicTab).getByRole('link', { name: /^Jandaira/ }).click()
    await read
    await expect(publicTab).toHaveURL('/')
    await expect(signOutButton(publicTab)).toBeVisible()
    await loseInternet(context)
    const requests = recordRequests(context)
    await signOutButton(page).click()
    await expectSignedOut(page)
    await expectVisitorHeader(publicTab)

    await publicTab.goBack()
    await expectAskedToSignIn(publicTab)
    const lessons = await openTab(context, '/minhas-aulas')
    await expectAskedToSignIn(lessons)
    const home = await openTab(context, '/')
    await expectVisitorHeader(home)
    await expect(home).toHaveURL('/')
    await page.goBack()
    await expect(page).toHaveURL('/')
    await page.goForward()
    await expectSignedOut(page)
    await page.reload()
    await expectSignedOut(page)
    expect(requests.filter((request) => !ALLOWED.test(request))).toEqual([])
    expect(requests).toContain('DELETE /api/v1/session')
  })

  test('"back" in the tab that signed out leads to "Entrar", without waiting for the API', async ({ page }) => {
    await openMyLessons(page)
    await header(page).getByRole('link', { name: /^Jandaira/ }).click()
    await expect(page).toHaveURL('/')
    await expect(signOutButton(page)).toBeVisible()
    await loseInternet(page.context())
    await signOutButton(page).click()
    await expectSignedOut(page)
    await page.context().unroute('**/api/**', abortOffline)
    api.neverAnswerSignOuts()
    await page.goBack()
    await expectAskedToSignIn(page)
  })

  test('the mark has no deadline', async ({ page, context }) => {
    await signOutOffline(page)
    await page.close()
    await changeMark(context, 60 * 24 * 30)
    const requests = recordRequests(context)
    const late = await openTab(context, '/minhas-aulas')
    await expectAskedToSignIn(late)
    expect(await readPendingSignOut(late)).toBe('yes')
    expect(requests.filter((request) => !ALLOWED.test(request))).toEqual([])
  })
})

test.describe('E01-REQ-11: when the connection is back', () => {
  test('with the page open, the old session ends by itself', async ({ page, context }) => {
    await openMyLessons(page)
    await api.setOffline(true)
    await signOutButton(page).click()
    await expectSignedOut(page)
    const requests = recordRequests(context)
    await api.setOffline(false)
    await expect.poll(() => readPendingSignOut(page)).toBeNull()
    await letTheTabSettle(page)
    // Só encerra: ler a sessão abriria aqui a conta de quem entrou depois.
    expect(new Set(requests)).toEqual(new Set(['DELETE /api/v1/session']))
    await expectSignedOut(page)
    await expectClosed(page)
  })

  test('with only the API back, in up to 1 minute', async ({ page }) => {
    await page.clock.install()
    await openMyLessons(page)
    api.goDown()
    await signOutButton(page).click()
    await expectSignedOut(page)
    await page.clock.runFor(MINUTE)
    expect(await readPendingSignOut(page)).toBe('yes')
    api.comeBack()
    await page.clock.runFor(MINUTE)
    await expectClosed(page)
    await expectSignedOut(page)
  })

  for (const minutes of [1, 11]) {
    test(`with everything closed, "Minhas aulas" opened after ${minutes} minutes`, async ({ page, context }) => {
      await signOutOffline(page)
      await page.close()
      await changeMark(context, minutes)
      await recoverInternet(context)
      const requests = recordRequests(context)
      const late = await context.newPage()
      const readShown = await recordFromTheStart(late)
      await late.goto('/minhas-aulas')
      await expectAskedToSignIn(late)
      expect(await readShown()).not.toContain('Ana')
      expect(requests[0]).toBe('DELETE /api/v1/session')
      expect(requests.filter((request) => request.startsWith('DELETE'))).toHaveLength(1)
      await expectClosed(late)
    })
  }

  test('with three tabs open, one closing is enough', async ({ page, context }) => {
    await signOutOffline(page)
    const tabs = await Promise.all([1, 2].map(() => context.newPage()))
    const readings = await Promise.all(tabs.map(recordFromTheStart))
    await Promise.all(tabs.map((tab) => tab.goto('/minhas-aulas')))
    for (const tab of tabs) await expectAskedToSignIn(tab)
    const closings = recordClosings(context)
    await recoverInternet(context)
    await expect.poll(() => readPendingSignOut(page)).toBeNull()
    await letTheTabSettle(page)
    expect(closings).toHaveLength(1)
    await expectSignedOut(page)
    for (const tab of tabs) await expectAskedToSignIn(tab)
    for (const read of readings) expect(await read()).not.toContain('Ana')
    await expectClosed(page)
  })

  test('with three tabs open and a mute API, the tries do not pile up', async ({ page, context }) => {
    await context.clock.install()
    await signOutOffline(page)
    const tabs = [page, await openTab(context, '/minhas-aulas'), await openTab(context, '/minhas-aulas')]
    for (const tab of tabs.slice(1)) await expectAskedToSignIn(tab)
    api.neverAnswerSignOuts()
    await recoverInternet(context)
    await expect.poll(() => api.receivedSignOuts.length).toBe(1)
    // A primeira tentativa desiste. Se as outras esperassem na fila, seria a vez delas.
    await context.clock.runFor(21_000)
    await letTheTabSettle(page)
    expect(api.receivedSignOuts).toHaveLength(1)
    expect(await readPendingSignOut(page)).toBe('yes')
  })

  test('a tab that still shows the account forgets it, and tells the others', async ({ page, context }) => {
    // Sem os avisos da aba que saiu, como se ela tivesse sido fechada antes de avisar.
    await page.addInitScript(() => {
      BroadcastChannel.prototype.postMessage = () => {}
    })
    const lessons = await openTab(context, '/minhas-aulas')
    const home = await openTab(context, '/')
    await expect(welcome(lessons)).toBeVisible()
    await expect(signOutButton(home)).toBeVisible()
    await signOutOffline(page)
    await expect(welcome(lessons)).toBeVisible()
    await context.unroute('**/api/**', abortOffline)
    await lessons.evaluate(() => window.dispatchEvent(new Event('online')))
    await expectSignedOut(lessons)
    await expectVisitorHeader(home)
    await expectClosed(page)
  })
})

test.describe('E01-REQ-11: someone signs in with the sign-out pending', () => {
  test('Bia, while the old session is still being closed', async ({ page, context }) => {
    await signOutOffline(page)
    const release = api.holdSignOuts()
    await recoverInternet(context)
    await expect.poll(() => api.receivedSignOuts.length).toBeGreaterThan(0)
    const biaTab = await openTab(context, '/entrar')
    await signIn(biaTab, 'bia@exemplo.com')
    await expect(biaTab.getByRole('status')).toHaveText('Entrando…')
    await letTheTabSettle(biaTab)
    expect(api.receivedSignIns).toEqual([])
    release()
    await expect(welcome(biaTab, 'Bia Lima')).toBeVisible()
    expect(await readPendingSignOut(biaTab)).toBeNull()
    await biaTab.reload()
    await expect(welcome(biaTab, 'Bia Lima')).toBeVisible()
    await expectSignedOut(page)
  })

  for (const [name, path, enter, person] of [
    ['Ana signs in again', '/entrar', (page: Page) => signIn(page, 'ana@exemplo.com'), 'Ana Souza'],
    ['Bia signs in', '/entrar', (page: Page) => signIn(page, 'bia@exemplo.com'), 'Bia Lima'],
    ['Ana creates an account', '/criar-conta', createAccount, 'Ana Souza'],
  ] as const) {
    test(`${name}, and the new account stays open`, async ({ page, context }) => {
      await page.clock.install()
      await signOutOffline(page)
      await header(page).locator(`a[href="${path}"]`).click()
      await expect(page).toHaveURL(path)
      // Os encerramentos continuam falhando: só a entrada apaga a marca.
      api.loseSignOutAnswers()
      await context.unroute('**/api/**', abortOffline)
      await enter(page)
      await expect(welcome(page, person)).toBeVisible()
      expect(await readPendingSignOut(page)).toBeNull()
      await page.reload()
      await expect(welcome(page, person)).toBeVisible()
      const requests = recordRequests(context)
      await page.clock.runFor(MINUTE)
      await letSimulatedTabSettle(page)
      expect(requests).toEqual([])
      await expect(welcome(page, person)).toBeVisible()
      expect(await askSession(page)).toBe(200)
    })
  }

  test('Bia, before the "Sair" of Ana gets its turn, and it does not close the account of Bia', async ({
    page,
    context,
  }) => {
    // A aba de Bia não conseguiu encerrar uma sessão vencida: ela não conta como aberta, e a entrada vai para a fila.
    await changeMark(context, 11)
    api.goDown()
    const biaTab = await openTab(context, '/entrar')
    await expect(header(biaTab).getByRole('link')).toHaveText([/^Jandaira/, 'Criar conta'])
    api.comeBack()
    await changeMark(context, 0)
    await openMyLessons(page)
    const attempts = api.receivedSignOuts.length
    const release = api.holdSignIns()
    await signIn(biaTab, 'bia@exemplo.com')
    await expect.poll(() => api.receivedSignIns.length).toBe(1)
    await signOutButton(page).click()
    await expect(signOutStatus(page)).toBeVisible()
    release()
    await expectSignedOut(page)
    await letTheTabSettle(biaTab)
    await expect(welcome(biaTab, 'Bia Lima')).toBeVisible()
    expect(api.receivedSignOuts).toHaveLength(attempts)
    await biaTab.reload()
    await expect(welcome(biaTab, 'Bia Lima')).toBeVisible()
  })

  test('a refused sign-in keeps the sign-out pending', async ({ page, context }) => {
    await signOutOffline(page)
    await signInLink(page).click()
    await expect(page).toHaveURL('/entrar')
    api.loseSignOutAnswers()
    await context.unroute('**/api/**', abortOffline)
    await signIn(page, 'ninguem@exemplo.com')
    await expect(page.getByText('O e-mail ou a senha não confere.')).toBeVisible()
    expect(await readPendingSignOut(page)).toBe('yes')
  })
})

test.describe('E01-REQ-09: the API did not say if there is an open account', () => {
  async function expectUnknownHeader(page: Page) {
    await expect(header(page).getByRole('link')).toHaveText([/^Jandaira/, 'Entrar'])
    await expect(header(page).getByRole('button')).toHaveText(['Sair'])
    await expect(page.locator('body')).not.toContainText('Ana')
  }

  test('"Sair" is there, and works', async ({ page }) => {
    await page.goto('/')
    await expect(signOutButton(page)).toBeVisible()
    api.goDown()
    await page.reload()
    await expectUnknownHeader(page)
    await signOutButton(page).click()
    await expectSignedOut(page)
    await expect(title(page)).toBeFocused()
    expect(await readPendingSignOut(page)).toBe('yes')
    api.comeBack()
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expectClosed(page)
  })

  test('says "Saindo…" while it waits', async ({ page }) => {
    api.goDown()
    await page.goto('/')
    await expectUnknownHeader(page)
    api.comeBack()
    const release = api.holdSignOuts()
    await signOutButton(page).click()
    await expect(signOutStatus(page)).toBeVisible()
    release()
    await expectSignedOut(page)
  })

  test('in "Entrar", only "Sair" is in the header', async ({ page }) => {
    api.goDown()
    await page.goto('/entrar')
    await expect(signOutButton(page)).toBeVisible()
    await expect(header(page).getByRole('link')).toHaveText([/^Jandaira/])
  })

  test('with the sign-out pending or the session expired, the header is the usual one', async ({ page, context }) => {
    await signOutOffline(page)
    await page.goto('/')
    await expectVisitorHeader(page)
    await recoverInternet(context)
    await expectClosed(page)
    await page.close()

    api.openAccount('Ana Souza')
    api.goDown()
    await changeMark(context, 11)
    await expectVisitorHeader(await openTab(context, '/'))
  })
})

test.describe('E01-REQ-11: the API refuses the sign-out (403)', () => {
  test('the account stays open, without the mark, and the error is not hidden', async ({ page, context }) => {
    await openMyLessons(page)
    const otherTab = await openTab(context, '/minhas-aulas')
    api.refuseSignOuts()
    const failed = page.waitForEvent('pageerror')
    await signOutButton(page).click()
    expect((await failed).message).toContain('A API não atendeu ao pedido')
    await expect(signOutStatus(page)).toHaveCount(0)
    await expect(welcome(page)).toBeVisible()
    await expect(welcome(otherTab)).toBeVisible()
    expect(await readPendingSignOut(page)).toBeNull()
    await page.reload()
    await expect(welcome(page)).toBeVisible()
  })
})

test.describe('INV-2: only the keyboard', () => {
  test('signs out without internet, and reaches "Entrar"', async ({ page }) => {
    await openMyLessons(page)
    await loseInternet(page.context())
    await signOutButton(page).focus()
    await page.keyboard.press('Enter')
    await expect(title(page)).toHaveText('Você saiu da Jandaira')
    await expect(title(page)).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(signInLink(page)).toBeFocused()
  })

  test('reaches "Entrar" and "Sair" when the API did not say if there is an account', async ({ page }) => {
    api.goDown()
    await page.goto('/')
    await expect(signOutButton(page)).toBeVisible()
    for (let press = 0; press < 3; press++) await page.keyboard.press('Tab')
    await expect(header(page).getByRole('link', { name: 'Entrar' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(signOutButton(page)).toBeFocused()
    await page.keyboard.press('Space')
    await expect(title(page)).toHaveText('Você saiu da Jandaira')
    await expect(title(page)).toBeFocused()
  })
})

/** Com o relógio de teste, o tempo da página só anda quando o teste manda. */
async function letSimulatedTabSettle(page: Page) {
  await page.clock.runFor(1_000)
  await page.evaluate(() => fetch('/icon.svg').then((response) => response.text()))
}
