import { type BrowserContext, expect, type Page, type Route, test } from '@playwright/test'
import { OPEN_PAGE_MARK, onlyTheMark, SimulatedApi } from './support/simulatedApi'

const PASSWORD = 'Bola#73fim'
const SIGN_IN_AGAIN = 'Entre de novo para continuar.'
const OFFLINE =
  'Sem internet, não dá para continuar. O que você escreveu está aqui. Tente de novo quando a internet voltar.'
const SERVER = 'Não conseguimos falar com a Jandaira. O que você escreveu está aqui. Tente de novo em alguns minutos.'
const MINUTE = 60_000

const header = (page: Page) => page.getByRole('banner')
const title = (page: Page) => page.getByRole('heading', { level: 1 })
const brand = (page: Page) => header(page).getByRole('link', { name: /^Jandaira/ })
const welcome = (page: Page, name = 'Ana Souza') => page.getByText(`Você entrou como ${name}.`)
const signOutButton = (page: Page) => page.getByRole('button', { name: 'Sair', exact: true })
const submitButton = (page: Page) => page.getByRole('button', { name: 'Entrar', exact: true })

// Com o service worker ativo, alguns pedidos não passariam pela API simulada.
test.use({ serviceWorkers: 'block' })

let api: SimulatedApi

test.beforeEach(async ({ context }) => {
  api = await startApi(context)
})

/** Sem a marca recente, que os outros testes têm: aqui, cada teste diz que marca o aparelho tem. */
async function startApi(context: BrowserContext) {
  const started = await SimulatedApi.start(context, { hasRecentMark: false })
  started.registerAccount('ana@exemplo.com', PASSWORD, 'Ana Souza')
  started.registerAccount('bia@exemplo.com', PASSWORD, 'Bia Lima')
  started.openAccount('Ana Souza')
  return started
}

/** Mexe na marca por uma página da mesma origem que não tem o site. */
async function changeMark(context: BrowserContext, minutesAgo: number | null) {
  const tab = await context.newPage()
  await tab.goto('/icon.svg')
  await tab.evaluate(
    ([key, savedAt]) => (savedAt === null ? localStorage.removeItem(key) : localStorage.setItem(key, savedAt)),
    [OPEN_PAGE_MARK, minutesAgo === null ? null : `${Date.now() - minutesAgo * MINUTE}`] as const,
  )
  await tab.close()
}

const readMark = (page: Page) => page.evaluate((key) => localStorage.getItem(key), OPEN_PAGE_MARK)

/** Anota todo texto que passa pela tela desde que a página começa a abrir, mesmo que por um instante. */
async function recordFromTheStart(page: Page): Promise<() => Promise<string>> {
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
function recordRequests(context: BrowserContext): string[] {
  const requests: string[] = []
  context.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (pathname.startsWith('/api/')) requests.push(`${request.method()} ${pathname}`)
  })
  return requests
}

async function openTab(context: BrowserContext, path: string) {
  const tab = await context.newPage()
  await tab.goto(path)
  return tab
}

async function openMyLessons(page: Page) {
  await changeMark(page.context(), 0)
  await page.goto('/minhas-aulas')
  await expect(welcome(page)).toBeVisible()
}

async function expectAskedToSignIn(page: Page, path = '/minhas-aulas') {
  await expect(page).toHaveURL(`/entrar?voltar=${encodeURIComponent(path)}`)
  await expect(title(page)).toHaveText('Entrar')
  await expect(page.getByText(SIGN_IN_AGAIN)).toBeVisible()
  await expect(page.locator('body')).not.toContainText('Ana')
}

async function expectPublicHome(page: Page) {
  await expect(header(page).getByRole('link')).toHaveText([/^Jandaira/, 'Entrar', 'Criar conta'])
  await expect(page).toHaveURL('/')
  await expect(page.getByText(SIGN_IN_AGAIN)).toHaveCount(0)
}

async function signIn(page: Page, email = 'ana@exemplo.com') {
  await page.getByLabel('Seu e-mail').fill(email)
  await page.getByLabel('Sua senha').fill(PASSWORD)
  await submitButton(page).click()
}

/**
 * Só a API fica sem resposta: os arquivos do site continuam chegando, como chegam da cópia que o aparelho guarda. Sem
 * service worker, o modo sem internet do Playwright não deixaria a página abrir.
 */
async function loseInternet(context: BrowserContext) {
  await context.addInitScript(() => Object.defineProperty(navigator, 'onLine', { get: () => false }))
  await context.route('**/api/**', abortOffline)
}

const recoverInternet = (context: BrowserContext) => context.unroute('**/api/**', abortOffline)

const abortOffline = (route: Route) => route.abort('internetdisconnected')

/** O que a API responde a quem ainda tem o cookie. */
const askSession = (page: Page) => page.evaluate(async () => (await fetch('/api/v1/session')).status)

async function dispatchPageTransition(page: Page, type: 'pagehide' | 'pageshow') {
  await page.evaluate((name) => {
    window.dispatchEvent(new PageTransitionEvent(name, { persisted: true }))
  }, type)
}

test.describe('E01-REQ-12: the account closes', () => {
  test('9 minutes after the only page is closed it is still open, and after 11 it is not', async ({ page, context }) => {
    await openMyLessons(page)
    await page.close()
    await changeMark(context, 9)
    const early = await openTab(context, '/minhas-aulas')
    await expect(welcome(early)).toBeVisible()
    expect(api.receivedSignOuts).toEqual([])

    await early.close()
    await changeMark(context, 11)
    const late = await context.newPage()
    const readShown = await recordFromTheStart(late)
    await late.goto('/minhas-aulas')
    await expectAskedToSignIn(late)
    expect(await readShown()).not.toContain('Ana')
    expect(api.receivedSignOuts).toHaveLength(1)
    expect(api.receivedSignOuts[0]).toHaveProperty('x-jandaira-request')
    expect(await askSession(late)).toBe(204)
  })

  test('a browser that forgot everything asks to sign in', async ({ page }) => {
    api.endSession()
    await page.goto('/minhas-aulas')
    await expectAskedToSignIn(page)
  })

  for (const [name, minutesAgo] of [
    ['missing', null],
    ['11 minutes in the future', -11],
  ] as const) {
    test(`with the mark ${name}`, async ({ page, context }) => {
      await changeMark(context, minutesAgo)
      await page.goto('/minhas-aulas')
      await expectAskedToSignIn(page)
      expect(api.receivedSignOuts).toHaveLength(1)
    })
  }

  test('in three tabs restored together, and the name never appears', async ({ context }) => {
    await changeMark(context, 11)
    const tabs = await Promise.all([1, 2, 3].map(() => context.newPage()))
    const readings = await Promise.all(tabs.map(recordFromTheStart))
    await Promise.all(tabs.map((tab) => tab.goto('/minhas-aulas')))
    for (const tab of tabs) await expectAskedToSignIn(tab)
    for (const read of readings) expect(await read()).not.toContain('Ana')
    expect(api.receivedSignOuts).toHaveLength(1)
  })

  test('nothing is asked before the API answers that the session is closed', async ({ page, context }) => {
    await changeMark(context, 11)
    const requests = recordRequests(context)
    const release = api.holdSignOuts()
    await page.goto('/minhas-aulas')
    await expect.poll(() => requests).toEqual(['DELETE /api/v1/session'])
    await expect(page.getByRole('main')).toHaveText('Abrindo…')
    await expect(header(page).getByRole('link')).toHaveText([/^Jandaira/])
    // Dá tempo de um pedido indevido acontecer.
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 300)))
    expect(requests).toEqual(['DELETE /api/v1/session'])
    release()
    await expectAskedToSignIn(page)
  })

  for (const path of ['/minhas-aulas', '/administracao/usuarios']) {
    test(`"${path}" asks to sign in, with the focus on the title, and comes back after it`, async ({ page, context }) => {
      api.registerAccount('ana@exemplo.com', PASSWORD, 'Ana Souza', 'ana', {
        administrator: path.startsWith('/administracao'),
      })
      await changeMark(context, 11)
      await page.goto(path)
      await expectAskedToSignIn(page, path)
      await expect(title(page)).toBeFocused()
      await expect(title(page)).toHaveAccessibleDescription(SIGN_IN_AGAIN)
      await signIn(page)
      await expect(page).toHaveURL(path)
      await expect(signOutButton(page)).toBeVisible()
    })
  }

  test('the home page stays, without the sentence', async ({ page, context }) => {
    await changeMark(context, 11)
    await page.goto('/')
    await expectPublicHome(page)
    expect(api.receivedSignOuts).toHaveLength(1)
  })

  test('only the keyboard: signs in again and goes back to the page', async ({ page, context }) => {
    await changeMark(context, 11)
    await page.goto('/minhas-aulas')
    await expect(title(page)).toHaveText('Entrar')
    await expect(title(page)).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.type('ana@exemplo.com')
    await page.keyboard.press('Tab')
    await page.keyboard.type(PASSWORD)
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL('/minhas-aulas')
    await expect(welcome(page)).toBeVisible()
  })
})

test.describe('AD-26: the account stays open', () => {
  test('the page saves the time every 10 seconds and when it is left', async ({ page, context }) => {
    await changeMark(context, 0)
    await page.clock.install()
    await page.goto('/minhas-aulas')
    await expect(welcome(page)).toBeVisible()
    const first = Number(await readMark(page))
    await page.clock.runFor(10_000)
    const second = Number(await readMark(page))
    expect(second - first).toBeGreaterThanOrEqual(9_000)
    await page.clock.runFor(5_000)
    await dispatchPageTransition(page, 'pagehide')
    expect(Number(await readMark(page)) - second).toBeGreaterThanOrEqual(4_000)
  })

  test('after 11 minutes without use, and a reload', async ({ page, context }) => {
    await changeMark(context, 0)
    await page.clock.install()
    await page.goto('/minhas-aulas')
    await expect(welcome(page)).toBeVisible()
    await page.clock.runFor(11 * MINUTE)
    await page.reload()
    await expect(welcome(page)).toBeVisible()
    expect(api.receivedSignOuts).toEqual([])
  })

  for (const [name, minutesAgo] of [
    ['expired', 11],
    ['missing', null],
  ] as const) {
    test(`with the mark ${name} and another tab open`, async ({ page, context }) => {
      await openMyLessons(page)
      await changeMark(context, minutesAgo)
      const otherTab = await openTab(context, '/minhas-aulas')
      await expect(welcome(otherTab)).toBeVisible()
      await expect(welcome(page)).toBeVisible()
      expect(api.receivedSignOuts).toEqual([])
    })
  }

  test('when the only page is reloaded with the mark expired, as after the computer sleeps', async ({ page, context }) => {
    await openMyLessons(page)
    await changeMark(context, 11)
    await page.reload()
    await expect(welcome(page)).toBeVisible()
    expect(api.receivedSignOuts).toEqual([])
  })

  test('after signing in where the mark was expired', async ({ page, context }) => {
    await changeMark(context, 11)
    await page.goto('/entrar')
    await signIn(page)
    await expect(welcome(page)).toBeVisible()
    await page.reload()
    await expect(welcome(page)).toBeVisible()
  })

  test('after creating an account where the mark was expired', async ({ page, context }) => {
    await changeMark(context, 11)
    await page.goto('/criar-conta')
    await page.getByLabel('Seu nome').fill('Bia Lima')
    await page.getByLabel('Seu e-mail').fill('nova@exemplo.com')
    await page.getByLabel('Crie uma senha').fill(PASSWORD)
    await page.getByLabel('Escreva a senha de novo').fill(PASSWORD)
    await page.getByRole('button', { name: 'Criar conta' }).click()
    await expect(welcome(page, 'Bia Lima')).toBeVisible()
    await page.reload()
    await expect(welcome(page, 'Bia Lima')).toBeVisible()
  })

  test('when she signs in while the old session is still being closed', async ({ context }) => {
    await changeMark(context, 11)
    const release = api.holdSignOuts()
    const tabs = await Promise.all([1, 2, 3].map(() => openTab(context, '/entrar')))
    await expect.poll(() => api.receivedSignOuts.length).toBe(1)
    const page = tabs[1] as Page
    await signIn(page, 'bia@exemplo.com')
    await expect(page.getByRole('status')).toHaveText('Entrando…')
    expect(api.receivedSignIns).toEqual([])
    release()
    await expect(welcome(page, 'Bia Lima')).toBeVisible()
    await page.reload()
    await expect(welcome(page, 'Bia Lima')).toBeVisible()
    expect(api.receivedSignOuts).toHaveLength(1)
  })

  test('when she signs in while another tab tries again to close the old session', async ({ page, context }) => {
    await changeMark(context, 11)
    api.goDown()
    await page.goto('/entrar')
    const otherTab = await openTab(context, '/')
    for (const tab of [page, otherTab]) {
      await expect(header(tab).getByRole('link', { name: 'Criar conta' })).toBeVisible()
    }
    api.comeBack()
    const release = api.holdSignOuts()
    const tried = otherTab.waitForRequest('**/api/v1/session')
    await brand(otherTab).click()
    await tried
    await signIn(page, 'bia@exemplo.com')
    await expect(page.getByRole('status')).toHaveText('Entrando…')
    expect(api.receivedSignIns).toEqual([])
    release()
    await expect(welcome(page, 'Bia Lima')).toBeVisible()
    await page.reload()
    await expect(welcome(page, 'Bia Lima')).toBeVisible()
  })

  test('a slow sign-in does not hold the other tabs', async ({ page, context }) => {
    await changeMark(context, 0)
    api.endSession()
    api.neverAnswerSignIns()
    await page.goto('/entrar')
    await expect(header(page).getByRole('link', { name: 'Criar conta' })).toBeVisible()
    await signIn(page)
    await expect(page.getByRole('status')).toHaveText('Entrando…')
    await expectPublicHome(await openTab(context, '/'))
  })

  test('touching a link of the same page asks nothing', async ({ page, context }) => {
    await changeMark(context, 0)
    await page.goto('/')
    await expect(signOutButton(page)).toBeVisible()
    const requests = recordRequests(context)
    await brand(page).click()
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 300)))
    expect(requests).toEqual([])
  })
})

test.describe('E01-REQ-12: the session ends with the tab open', () => {
  test('changing pages and coming back asks to sign in again', async ({ page }) => {
    await openMyLessons(page)
    api.endSession()
    await brand(page).click()
    await expectPublicHome(page)
    await page.goBack()
    await expectAskedToSignIn(page)
  })

  test('the other tab finds out too, and none says she signed out', async ({ page, context }) => {
    await openMyLessons(page)
    const otherTab = await openTab(context, '/minhas-aulas')
    await expect(welcome(otherTab)).toBeVisible()
    const readShown = await recordChanges(otherTab)
    api.endSession()
    await brand(page).click()
    await expectPublicHome(page)
    await expectAskedToSignIn(otherTab)
    expect(await readShown()).not.toContain('Você saiu')
  })

  test('also when the password is changed in a tab that did not know about the account', async ({ page, context }) => {
    await changeMark(context, 0)
    api.endSession()
    api.addResetCode('ana@exemplo.com', '482913')
    const passwordTab = await openTab(context, '/esqueci-a-senha')
    await expect(header(passwordTab).getByRole('link', { name: 'Entrar' })).toBeVisible()
    api.openAccount('Ana Souza')
    await openMyLessons(page)
    const otherTab = await openTab(context, '/minhas-aulas')
    await expect(welcome(otherTab)).toBeVisible()
    const readings = await Promise.all([page, otherTab].map(recordChanges))

    await passwordTab.getByLabel('Seu e-mail').fill('ana@exemplo.com')
    await passwordTab.getByRole('button', { name: 'Já tenho um código' }).click()
    await passwordTab.getByLabel('Código').fill('482913')
    await passwordTab.getByRole('button', { name: 'Continuar' }).click()
    await passwordTab.getByLabel('Crie uma senha').fill('Lua#82bento')
    await passwordTab.getByLabel('Escreva a senha de novo').fill('Lua#82bento')
    await passwordTab.getByRole('button', { name: 'Trocar a senha' }).click()

    await expect(title(passwordTab)).toHaveText('Senha trocada')
    for (const tab of [page, otherTab]) await expectAskedToSignIn(tab)
    for (const read of readings) expect(await read()).not.toContain('Você saiu')
  })

  test('a "Sair" that failed long ago does not count when the session ends later', async ({ page, context }) => {
    await openMyLessons(page)
    const otherTab = await openTab(context, '/minhas-aulas')
    await expect(welcome(otherTab)).toBeVisible()
    api.goDown()
    await signOutButton(page).click()
    await expect(page.getByRole('alert')).not.toBeEmpty()
    api.comeBack()
    const answered = page.waitForResponse('**/api/v1/session')
    await brand(page).click()
    await answered
    await expect(signOutButton(page)).toBeVisible()

    api.endSession()
    await header(page).getByRole('link', { name: 'Minhas aulas' }).click()
    await expectAskedToSignIn(page)
    await expectAskedToSignIn(otherTab)
  })
})

test.describe('E01-REQ-12: the expired session cannot be closed', () => {
  const failures = [
    { name: 'without internet', message: OFFLINE, start: loseInternet, end: recoverInternet },
    { name: 'with the API down', message: SERVER, start: async () => api.goDown(), end: async () => api.comeBack() },
  ]

  for (const { name, message, start, end } of failures) {
    test.describe(name, () => {
      let requests: string[]

      test.beforeEach(async ({ context }) => {
        await changeMark(context, 11)
        requests = recordRequests(context)
        await start(context)
      })

      const expectNothingAsked = () =>
        expect(requests.filter((request) => !/^(DELETE|POST) \/api\/v1\/session$/.test(request))).toEqual([])

      test('the page acts as if there were no account, and "Entrar" says what failed', async ({ page, context }) => {
        const readShown = await recordFromTheStart(page)
        await page.goto('/minhas-aulas')
        await expectAskedToSignIn(page)
        const home = await openTab(context, '/')
        await expectPublicHome(home)
        await signIn(page)
        await expect(page.getByRole('alert')).toHaveText(message)
        expect(await readShown()).not.toContain('Ana Souza')
        expect(await readMark(page)).toBeNull()
        expectNothingAsked()
      })

      test('reloading after it is back still asks to sign in', async ({ page }) => {
        await page.goto('/minhas-aulas')
        await expectAskedToSignIn(page)
        await page.reload()
        await expectAskedToSignIn(page)
        await end(page.context())
        await page.reload()
        await expectAskedToSignIn(page)
        expect(await askSession(page)).toBe(204)
      })

      for (const path of ['/minhas-aulas', '/']) {
        test(`from "${path}", touching the name Jandaira does not open the account again`, async ({ page }) => {
          await page.goto(path)
          await expect(header(page).getByRole('link', { name: 'Criar conta' })).toBeVisible()
          await end(page.context())
          const readShown = await recordChanges(page)
          await brand(page).click()
          await expectPublicHome(page)
          await expect.poll(() => askSession(page)).toBe(204)
          expect(await readShown()).not.toContain('Ana')
        })
      }

      test('another tab does not open the account again', async ({ page, context }) => {
        await page.goto('/minhas-aulas')
        await expectAskedToSignIn(page)
        await end(page.context())
        const otherTab = await openTab(context, '/minhas-aulas')
        await expectAskedToSignIn(otherTab)
        await brand(page).click()
        await expectPublicHome(page)
        await expect.poll(() => askSession(page)).toBe(204)
      })

      test('signing in after it is back opens the new account, and it stays', async ({ page }) => {
        await page.goto('/minhas-aulas')
        await expectAskedToSignIn(page)
        await end(page.context())
        await signIn(page, 'bia@exemplo.com')
        await expect(welcome(page, 'Bia Lima')).toBeVisible()
        await page.reload()
        await expect(welcome(page, 'Bia Lima')).toBeVisible()
      })
    })
  }
})

test.describe('AD-26: what stays in the device', () => {
  test('only the mark, only with the time, with the account open and after signing out', async ({ page, context }) => {
    const readStorage = () =>
      page.evaluate(async () => ({
        local: { ...localStorage },
        session: Object.keys(sessionStorage).filter((key) => !key.startsWith('react-router')),
        databases: (await indexedDB.databases()).map(({ name }) => name),
      }))
    const expected = { local: onlyTheMark, session: [], databases: [] }
    await changeMark(context, 11)
    await page.goto('/entrar')
    await signIn(page)
    await expect(welcome(page)).toBeVisible()
    expect(await readStorage()).toEqual(expected)
    await signOutButton(page).click()
    await expect(title(page)).toHaveText('Você saiu da Jandaira')
    expect(await readStorage()).toEqual(expected)
  })
})

test.describe('E01-REQ-12: "back" from another site', () => {
  for (const [minutesAgo, isOpen] of [
    [9, true],
    [11, false],
  ] as const) {
    test(`after ${minutesAgo} minutes, with the page opened again`, async ({ page, context }) => {
      await openMyLessons(page)
      const readShown = await recordFromTheStart(page)
      await page.goto('about:blank')
      await changeMark(context, minutesAgo)
      await page.goBack()
      if (isOpen) return expect(welcome(page)).toBeVisible()
      await expectAskedToSignIn(page)
      expect(await readShown()).not.toContain('Ana')
    })
  }

  test('a check interrupted by leaving the page does not count it as open', async ({ page, context }) => {
    await changeMark(context, 11)
    const release = api.holdSignOuts()
    await page.goto('/')
    await expect.poll(() => api.receivedSignOuts.length).toBe(1)
    await dispatchPageTransition(page, 'pagehide')
    const answered = page.waitForResponse('**/api/v1/session')
    release()
    await answered
    await expect.poll(() => page.evaluate(async () => (await navigator.locks.query()).held?.length)).toBe(0)
    expect(await readMark(page)).toBeNull()

    await dispatchPageTransition(page, 'pageshow')
    await expectPublicHome(page)
    await expect.poll(() => readMark(page)).not.toBeNull()
  })
})

test.describe('E01-REQ-12: the page is really frozen', () => {
  // O mesmo servidor com outro nome é outro site.
  const ANOTHER_SITE = 'http://127.0.0.1:8080/saude'
  let context: BrowserContext

  test.beforeEach(async ({ playwright, contextOptions, baseURL }) => {
    test.skip(test.info().project.name !== 'desktop', 'só o Chromium completo congela a página')
    // O Playwright desliga o bfcache, e só o Chromium completo o tem.
    const browser = await playwright.chromium.launch({
      channel: 'chromium',
      ignoreDefaultArgs: ['--disable-back-forward-cache'],
    })
    context = await browser.newContext({ ...contextOptions, baseURL })
    api = await startApi(context)
  })

  test.afterEach(() => context?.browser()?.close())

  for (const [minutesAgo, isOpen] of [
    [9, true],
    [11, false],
  ] as const) {
    test(`"back" after ${minutesAgo} minutes`, async () => {
      const page = await context.newPage()
      await openMyLessons(page)
      await recordWhatComesBack(page)
      await page.goto(ANOTHER_SITE)
      await changeMark(context, minutesAgo)
      // O goBack do Playwright não termina quando a página volta do bfcache.
      await page.evaluate(() => history.back())

      if (isOpen) await expect(welcome(page)).toBeVisible()
      else await expectAskedToSignIn(page)
      const shown = await page.evaluate(() => (window as unknown as { shown?: string[] }).shown)
      expect(shown?.[0], 'a página precisa voltar congelada, e não abrir de novo').toContain('Abrindo…')
      if (!isOpen) expect(shown?.join('\n')).not.toMatch(/Ana|Minhas aulas/)
      expect(api.receivedSignOuts).toHaveLength(isOpen ? 0 : 1)
    })
  }

  test('a frozen page does not count as open for a new tab', async () => {
    const page = await context.newPage()
    await openMyLessons(page)
    await page.goto(ANOTHER_SITE)
    await changeMark(context, 11)
    const newTab = await openTab(context, '/minhas-aulas')
    await expectAskedToSignIn(newTab)
  })
})

/** Anota todo texto que passa pela tela a partir de agora. */
async function recordChanges(page: Page): Promise<() => Promise<string>> {
  await page.evaluate(() => {
    const shown: string[] = [document.body.innerText]
    Object.assign(window, { shown })
    new MutationObserver(() => shown.push(document.body.innerText)).observe(document.body, {
      childList: true,
      characterData: true,
      subtree: true,
    })
  })
  return () => page.evaluate(() => (window as unknown as { shown: string[] }).shown.join('\n'))
}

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
