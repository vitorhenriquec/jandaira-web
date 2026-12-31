import { type BrowserContext, expect, type Page, test } from '@playwright/test'
import { onlyTheMark, SimulatedApi } from './support/simulatedApi'

const PASSWORD = 'Bola#73fim'
const REFUSED =
  'O e-mail ou a senha não confere. Toque em Mostrar a senha, o botão do olho, e confira. Letra maiúscula e minúscula fazem diferença.'
const OFFLINE =
  'Sem internet, não dá para continuar. O que você escreveu está aqui. Tente de novo quando a internet voltar.'
const SERVER =
  'Não conseguimos falar com a Jandaira. O que você escreveu está aqui. Tente de novo em alguns minutos.'
const waitMessage = (wait: string) => `Foram muitas tentativas. Espere ${wait} e tente de novo.`
const SIGN_IN_AGAIN = 'Entre de novo para continuar.'

const header = (page: Page) => page.getByRole('banner')
const title = (page: Page) => page.getByRole('heading', { level: 1 })
const emailField = (page: Page) => page.getByLabel('Seu e-mail')
const passwordField = (page: Page) => page.getByLabel('Sua senha')
const submitButton = (page: Page) => page.getByRole('button', { name: 'Entrar', exact: true })
const signOutButton = (page: Page) => page.getByRole('button', { name: 'Sair', exact: true })
const showButton = (page: Page) => page.getByRole('button', { name: 'Mostrar a senha' })

// Com o service worker ativo, alguns pedidos não passariam pela API simulada.
test.use({ serviceWorkers: 'block' })

let api: SimulatedApi

test.beforeEach(async ({ context }) => {
  api = await SimulatedApi.start(context)
  api.registerAccount('ana@exemplo.com', PASSWORD, 'Ana Souza')
  api.registerAccount('bia@exemplo.com', PASSWORD, 'Bia Lima')
})

async function fillForm(page: Page, email = 'ana@exemplo.com', password = PASSWORD) {
  await emailField(page).fill(email)
  await passwordField(page).fill(password)
}

async function expectForm(page: Page, email: string, password: string) {
  await expect(emailField(page)).toHaveValue(email)
  await expect(passwordField(page)).toHaveValue(password)
}

async function expectSignedIn(page: Page, name = 'Ana Souza') {
  await expect(page).toHaveURL('/minhas-aulas')
  await expect(page.getByText(`Você entrou como ${name}.`)).toBeVisible()
}

async function openTab(context: BrowserContext, path: string) {
  const tab = await context.newPage()
  await tab.goto(path)
  return tab
}

/** Os links do cabeçalho só aparecem depois que a API diz que não há conta aberta. */
async function openWithoutAccount(page: Page, path: string) {
  await page.goto(path)
  await expect(header(page).getByRole('link', { name: /^(Entrar|Criar conta)$/ })).toBeVisible()
}

/** Deixa a conta de Ana aberta em "Minhas aulas" e, em outra aba aberta antes, o formulário pedido. */
async function openAnaBeside(page: Page, context: BrowserContext, path: string) {
  await openWithoutAccount(page, path)
  api.openAccount('Ana Souza')
  const anaTab = await openTab(context, '/minhas-aulas')
  await expectSignedIn(anaTab)
  return anaTab
}

async function expectSignedOut(page: Page) {
  await expect(page).toHaveURL('/voce-saiu')
  await expect(title(page)).toHaveText('Você saiu da Jandaira')
  await expect(page.locator('body')).not.toContainText(/Ana|Bia/)
}

/** Dá tempo de um pedido indevido acontecer: a página responde depois de a fila de tarefas esvaziar. */
async function letTheTabSettle(page: Page) {
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 300)))
}

test.describe('E01-REQ-05: reach "Entrar"', () => {
  test('the header brings "Entrar" and "Criar conta", outside any menu', async ({ page }) => {
    await page.goto('/')
    await expect(header(page).getByRole('link')).toHaveText([/^Jandaira/, 'Entrar', 'Criar conta'])
    for (const name of ['Entrar', 'Criar conta']) {
      await expect(header(page).getByRole('link', { name })).toBeInViewport({ ratio: 1 })
    }
    await page.goto('/criar-conta')
    await expect(header(page).getByRole('link')).toHaveText([/^Jandaira/, 'Entrar'])
  })

  test('opens empty, with the password hidden and the focus on the title', async ({ page }) => {
    await page.goto('/')
    await header(page).getByRole('link', { name: 'Entrar' }).click()

    await expect(page).toHaveURL('/entrar')
    await expect(page).toHaveTitle('Entrar | Jandaira')
    await expect(title(page)).toHaveText('Entrar')
    await expect(title(page)).toBeFocused()
    await expectForm(page, '', '')
    await expect(passwordField(page)).toHaveAttribute('type', 'password')
    await expect(submitButton(page)).toBeEnabled()
    await expect(page.getByText(SIGN_IN_AGAIN)).toHaveCount(0)
    await expect(title(page)).toHaveAccessibleDescription('')
    await expect(header(page).getByRole('link')).toHaveText([/^Jandaira/, 'Criar conta'])
  })

  test('asks only for e-mail and password, and tells the browser which is which', async ({ page }) => {
    await page.goto('/entrar')
    const fields = page.locator('input, select, textarea')
    expect(await fields.evaluateAll((all) => all.map((field) => field.getAttribute('autocomplete')))).toEqual([
      'username',
      'current-password',
    ])
    await expect(page.getByRole('main')).not.toContainText(/Google/)
    await expect(page.getByRole('main').getByRole('link', { name: 'Esqueci a senha' })).toBeVisible()
  })

  test('says in words, before the fields, that every field is required', async ({ page }) => {
    await page.goto('/entrar')
    const note = page.getByText('Preencha todos os campos.', { exact: true })
    await expect(note).toBeVisible()
    const noteTop = (await note.boundingBox())?.y ?? Infinity
    expect(noteTop).toBeLessThan((await emailField(page).boundingBox())?.y ?? 0)
  })

  test('asks not to save the password, below the field and in its description', async ({ page }) => {
    const warning = 'Outras pessoas usam este aparelho? Não salve a senha no navegador.'
    await page.goto('/entrar')
    await expect(passwordField(page)).toHaveAccessibleDescription(warning)
    const warningTop = (await page.getByText(warning).boundingBox())?.y ?? 0
    expect(warningTop).toBeGreaterThan((await passwordField(page).boundingBox())?.y ?? Infinity)
  })

  test('leads to "Minhas aulas" when the account is open', async ({ page }) => {
    api.openAccount('Ana Souza')
    await page.goto('/entrar')
    await expectSignedIn(page)
  })
})

test.describe('E01-REQ-05: sign in', () => {
  test('opens "Minhas aulas" with the name, and keeps nothing in the device', async ({ page, context }) => {
    await page.goto('/entrar')
    await fillForm(page)
    await submitButton(page).click()

    await expectSignedIn(page)
    await expect(title(page)).toBeFocused()
    expect(api.receivedSignIns).toEqual([{ email: 'ana@exemplo.com', password: PASSWORD }])
    expect(api.receivedHeaders[0]).toHaveProperty('x-jandaira-request')
    const stored = await page.evaluate(async () => ({
      local: { ...localStorage },
      session: Object.keys(sessionStorage).filter((key) => !key.startsWith('react-router')),
      everything: JSON.stringify([{ ...sessionStorage }, history.state]),
      databases: (await indexedDB.databases()).map(({ name }) => name),
    }))
    expect(stored.local).toEqual(onlyTheMark)
    expect(stored).toMatchObject({ session: [], databases: [] })
    expect(stored.everything).not.toMatch(/ana|Ana|Bola/)
    expect(await context.cookies()).toEqual([])
  })

  test('accepts the e-mail in capitals and with a space after it', async ({ page }) => {
    await page.goto('/entrar')
    await fillForm(page, 'ANA@Exemplo.com ')
    await submitButton(page).click()
    await expectSignedIn(page)
  })

  test('goes back to the page asked for, with its parameter', async ({ page }) => {
    await page.goto('/minhas-aulas?x=1#fim')
    await expect(page).toHaveURL('/entrar?voltar=%2Fminhas-aulas%3Fx%3D1%23fim')
    await expect(title(page)).toBeFocused()
    await expect(page.getByText(SIGN_IN_AGAIN)).toBeVisible()
    // O foco vai ao título: sem esta ligação, o leitor de tela pularia a frase.
    await expect(title(page)).toHaveAccessibleDescription(SIGN_IN_AGAIN)
    await fillForm(page)
    await submitButton(page).click()
    await expect(page).toHaveURL('/minhas-aulas?x=1#fim')
    await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()
  })

  for (const address of [
    'https://outro.exemplo/',
    '//outro.exemplo',
    '/\\outro.exemplo',
    '/.//outro.exemplo',
    'javascript:document.title="x"',
  ]) {
    test(`ignores "${address}" as the page to go back to`, async ({ page }) => {
      await page.goto(`/entrar?voltar=${encodeURIComponent(address)}`)
      await expect(page.getByText(SIGN_IN_AGAIN)).toHaveCount(0)
      await fillForm(page)
      await submitButton(page).click()
      await expectSignedIn(page)
    })
  }
})

test.describe('E01-REQ-05: another person in the same browser', () => {
  test('signs in, and the tab of the first one signs out by itself and stays so', async ({ page, context }) => {
    const anaTab = await openAnaBeside(page, context, '/entrar')
    await fillForm(page, 'bia@exemplo.com')
    await submitButton(page).click()

    await expectSignedIn(page, 'Bia Lima')
    await expectSignedOut(anaTab)
    await letTheTabSettle(anaTab)
    await expectSignedOut(anaTab)
    await expectSignedIn(page, 'Bia Lima')
    await expect(page.locator('body')).not.toContainText('Ana')
  })

  test('creates an account, and the tab of the first one signs out by itself', async ({ page, context }) => {
    const anaTab = await openAnaBeside(page, context, '/criar-conta')
    await page.getByLabel('Seu nome').fill('Bia Lima')
    await emailField(page).fill('nova@exemplo.com')
    await page.getByLabel('Crie uma senha').fill(PASSWORD)
    await page.getByLabel('Escreva a senha de novo').fill(PASSWORD)
    await page.getByRole('button', { name: 'Criar conta' }).click()

    await expectSignedIn(page, 'Bia Lima')
    await expectSignedOut(anaTab)
  })

  test('also when both have the same name', async ({ page, context }) => {
    api.registerAccount('outra-ana@exemplo.com', PASSWORD, 'Ana Souza', 'outra conta')
    const anaTab = await openAnaBeside(page, context, '/entrar')
    await fillForm(page, 'outra-ana@exemplo.com')
    await submitButton(page).click()
    await expectSignedIn(page)
    await expectSignedOut(anaTab)
  })

  test('also when the first answer is lost and she tries again', async ({ page, context }) => {
    const anaTab = await openAnaBeside(page, context, '/entrar')
    api.loseFirstSignInAnswer()
    await fillForm(page, 'bia@exemplo.com')
    await submitButton(page).click()
    await expect(page.getByRole('alert')).toHaveText(SERVER)
    await expectForm(page, 'bia@exemplo.com', PASSWORD)

    await submitButton(page).click()
    await expectSignedIn(page, 'Bia Lima')
    await expectSignedOut(anaTab)
  })

  test('also when her form is gone before the answer arrives', async ({ page, context }) => {
    const anaTab = await openAnaBeside(page, context, '/entrar')
    const release = api.delaySignInAnswers()
    await fillForm(page, 'bia@exemplo.com')
    const sent = page.waitForRequest((request) => request.method() === 'POST')
    await submitButton(page).click()
    await sent
    await header(page).getByRole('link', { name: /^Jandaira/ }).click()
    await expect(page).toHaveURL('/')
    release()
    await expectSignedOut(anaTab)
    await expect(signOutButton(page)).toBeVisible()
  })

  test('a public page of the first one stays, without her account', async ({ page, context }) => {
    await openWithoutAccount(page, '/entrar')
    api.openAccount('Ana Souza')
    const publicTab = await openTab(context, '/')
    await expect(signOutButton(publicTab)).toBeVisible()
    await fillForm(page, 'bia@exemplo.com')
    await submitButton(page).click()
    await expectSignedIn(page, 'Bia Lima')
    await expect(header(publicTab).getByRole('link', { name: 'Entrar' })).toBeVisible()
    await expect(signOutButton(publicTab)).toHaveCount(0)
    await expect(publicTab).toHaveURL('/')
  })

  test('a tab finds out on its own when it changes pages, and never shows the other person', async ({ page }) => {
    api.openAccount('Ana Souza')
    await page.goto('/')
    await expect(signOutButton(page)).toBeVisible()
    api.openAccount('Bia Lima')
    await header(page).getByRole('link', { name: 'Minhas aulas' }).click()
    await expectSignedOut(page)
  })

  test('a tab that cannot check who signed in stops showing the first person', async ({ page, context }) => {
    const anaTab = await openAnaBeside(page, context, '/entrar')
    // Só a aba de Ana fica sem resposta; a de Bia continua falando com a API.
    await anaTab.route('**/api/v1/session', (route) => route.fulfill({ status: 503, body: 'fora do ar' }))
    await fillForm(page, 'bia@exemplo.com')
    await submitButton(page).click()

    await expectSignedIn(page, 'Bia Lima')
    await expect(anaTab.getByRole('alert')).toHaveText(
      'Não conseguimos falar com a Jandaira. Tente de novo em alguns minutos.',
    )
    await expect(anaTab).toHaveURL('/minhas-aulas')
    await expect(anaTab.locator('body')).not.toContainText(/Ana|Você saiu/)
    await expect(header(anaTab).getByRole('link')).toHaveText([/^Jandaira/, 'Entrar'])
    await expect(header(anaTab).getByRole('button')).toHaveText(['Sair'])
  })

  test('a check that the tab makes on its own keeps the known account when it gets no answer', async ({ page }) => {
    api.openAccount('Ana Souza')
    await page.goto('/')
    await expect(signOutButton(page)).toBeVisible()
    api.goDown()
    const answered = page.waitForResponse('**/api/v1/session')
    await header(page).getByRole('link', { name: 'Minhas aulas' }).click()
    await answered
    await letTheTabSettle(page)
    await expectSignedIn(page)
  })

  test('a refusal closes nobody', async ({ page, context }) => {
    const anaTab = await openAnaBeside(page, context, '/entrar')
    await fillForm(page, 'bia@exemplo.com', 'Bola#73fin')
    await submitButton(page).click()
    await expect(page.getByText(REFUSED)).toBeFocused()
    await letTheTabSettle(anaTab)
    await expectSignedIn(anaTab)
  })

  test('the same person signs in again, and both tabs stay open', async ({ page, context }) => {
    const anaTab = await openAnaBeside(page, context, '/entrar')
    const checked = anaTab.waitForResponse('**/api/v1/session')
    await fillForm(page)
    await submitButton(page).click()
    await expectSignedIn(page)
    await checked
    await letTheTabSettle(anaTab)
    await expectSignedIn(anaTab)
  })

  test('the message between tabs has nothing about the person', async ({ page }) => {
    await page.goto('/entrar')
    await page.evaluate(() => {
      const sent: unknown[] = []
      Object.assign(window, { sent })
      BroadcastChannel.prototype.postMessage = function (message) {
        sent.push([this.name, message])
      }
    })
    await fillForm(page)
    await submitButton(page).click()
    await expectSignedIn(page)
    expect(await page.evaluate(() => (window as unknown as { sent: unknown[] }).sent)).toEqual([
      ['jandaira-session', 'check-session'],
    ])
  })
})

test.describe('E01-REQ-04: the e-mail already has an account', () => {
  test.beforeEach(async ({ page }) => {
    api.refuseSignUps(409, [{ field: 'email', code: 'ALREADY_USED' }])
    await page.goto('/')
    await header(page).getByRole('link', { name: 'Criar conta' }).click()
    await page.getByLabel('Seu nome').fill('Ana Souza')
    await emailField(page).fill('ana@exemplo.com')
    await page.getByLabel('Crie uma senha').fill(PASSWORD)
    await page.getByLabel('Escreva a senha de novo').fill(PASSWORD)
    await page.getByRole('button', { name: 'Criar conta' }).click()
    await page.getByRole('button', { name: 'Entrar com este e-mail' }).click()
    await expect(title(page)).toHaveText('Entrar')
  })

  test('"Entrar" opens with the e-mail written and the password empty', async ({ page }) => {
    await expect(page).toHaveURL('/entrar')
    await expect(title(page)).toBeFocused()
    await expectForm(page, 'ana@exemplo.com', '')
    await passwordField(page).fill(PASSWORD)
    await submitButton(page).click()
    await expectSignedIn(page)
  })

  test('the e-mail is not in the address, in the history or in the device', async ({ page }) => {
    const kept = await page.evaluate(() =>
      JSON.stringify([location.href, history.state, { ...localStorage }, { ...sessionStorage }, document.cookie]),
    )
    expect(kept).not.toMatch(/ana@|ana%40/)
  })

  test('the e-mail serves once, and does not come back after the person leaves', async ({ page }) => {
    await passwordField(page).fill(PASSWORD)
    await submitButton(page).click()
    await expectSignedIn(page)
    await signOutButton(page).click()
    await expectSignedOut(page)
    await page.getByRole('main').getByRole('link', { name: 'Entrar' }).click()
    await expectForm(page, '', '')
    for (let step = 0; step < 3; step++) {
      await page.goBack()
      await expect(title(page)).toBeVisible()
      for (const input of await page.locator('input').all()) await expect(input).toHaveValue('')
      await expect(page.locator('body')).not.toContainText(/ana@|Ana/)
    }
  })

  test('the e-mail does not come back to someone who only left the screen', async ({ page }) => {
    await header(page).getByRole('link', { name: /^Jandaira/ }).click()
    await header(page).getByRole('link', { name: 'Entrar' }).click()
    await expectForm(page, '', '')
  })
})

test.describe('E01-REQ-06: e-mail or password does not match', () => {
  for (const [reason, email, password] of [
    ['unknown e-mail', 'ninguem@exemplo.com', PASSWORD],
    ['wrong password', 'ana@exemplo.com', 'Bola#73fin'],
    ['password outside the rule', 'ana@exemplo.com', 'curta'],
  ] as const) {
    test(`${reason}: the same message, with the focus, and the fields as they were`, async ({ page }) => {
      await page.goto('/entrar')
      await fillForm(page, email, password)
      await submitButton(page).click()

      await expect(page.getByText(REFUSED, { exact: true })).toBeFocused()
      // A mensagem chama o botão pelo nome que o leitor de tela anuncia.
      await expect(showButton(page)).toBeVisible()
      await expect(page.locator('[role="alert"], [role="status"]').filter({ hasText: 'confere' })).toHaveCount(0)
      await expectForm(page, email, password)
      await expect(page).toHaveURL('/entrar')
      expect(api.receivedSignIns).toEqual([{ email, password }])
    })
  }

  test('the message takes the focus again at each refusal, and goes away at the right password', async ({ page }) => {
    await page.goto('/entrar')
    await fillForm(page, 'ana@exemplo.com', 'Bola#73fin')
    for (let attempt = 0; attempt < 2; attempt++) {
      await passwordField(page).press('Enter')
      await expect(page.getByText(REFUSED)).toBeFocused()
    }
    await passwordField(page).fill(PASSWORD)
    await passwordField(page).press('Enter')
    await expectSignedIn(page)
  })
})

test.describe('E01-REQ-07: too many attempts', () => {
  const notice = (page: Page) => page.getByText('Foram muitas tentativas.')

  test('the notice takes the focus, and the fields stay as they were, with the password hidden', async ({ page }) => {
    api.limitSignIns(900)
    await page.goto('/entrar')
    await fillForm(page)
    await showButton(page).click()
    await submitButton(page).click()

    await expect(notice(page)).toHaveText(waitMessage('15 minutos'))
    await expect(notice(page)).toBeFocused()
    await expectForm(page, 'ana@exemplo.com', PASSWORD)
    await expect(passwordField(page)).toHaveAttribute('type', 'password')
    await expect(page).toHaveURL('/entrar')
  })

  test('the notice is a paragraph outside any live region, and blocks neither the fields nor "Entrar"', async ({
    page,
  }) => {
    api.limitSignIns(900)
    await page.goto('/entrar')
    await fillForm(page)
    await submitButton(page).click()
    await expect(notice(page)).toBeFocused()

    expect(await notice(page).evaluate((element) => element.tagName)).toBe('P')
    expect(await notice(page).evaluate((element) => element.closest('[role], [aria-live], output'))).toBeNull()
    await expect(page.getByRole('alert')).toHaveText('')
    await expect(page.getByRole('status')).toHaveText('')
    for (const field of [emailField(page), passwordField(page)]) {
      await expect(field).not.toHaveAttribute('aria-invalid', 'true')
    }
    await expect(submitButton(page)).toBeEnabled()
    await expect(submitButton(page)).not.toHaveAttribute('disabled')
    await expect(submitButton(page)).not.toHaveAttribute('aria-disabled')
  })

  test('trying again takes the focus back to the notice, with the new minutes, until she signs in', async ({ page }) => {
    await page.goto('/entrar')
    await fillForm(page)
    for (const [seconds, wait] of [
      [900, '15 minutos'],
      [550, '10 minutos'],
      [40, '1 minuto'],
    ] as const) {
      api.limitSignIns(seconds)
      await submitButton(page).click()
      await expect(page.getByText(waitMessage(wait), { exact: true })).toBeFocused()
      await expect(notice(page)).toHaveCount(1)
    }
    api.liftSignInLimit()
    await submitButton(page).click()
    await expectSignedIn(page)
    expect(api.receivedSignIns).toHaveLength(4)
  })

  test('it replaces the message of the wrong password, and the other way around', async ({ page }) => {
    await page.goto('/entrar')
    await fillForm(page, 'ana@exemplo.com', 'Bola#73fin')
    await submitButton(page).click()
    await expect(page.getByText(REFUSED)).toBeFocused()
    api.limitSignIns(900)
    await submitButton(page).click()
    await expect(notice(page)).toBeFocused()
    await expect(page.getByText(REFUSED)).toHaveCount(0)
    api.liftSignInLimit()
    await submitButton(page).click()
    await expect(page.getByText(REFUSED)).toBeFocused()
    await expect(notice(page)).toHaveCount(0)
  })

  test('without knowing how long, the screen says the server failed', async ({ page }) => {
    api.limitSignIns()
    await page.goto('/entrar')
    await fillForm(page)
    await submitButton(page).click()
    await expect(page.getByRole('alert')).toHaveText(SERVER)
    await expectForm(page, 'ana@exemplo.com', PASSWORD)
  })

  test('a person who is already in stays in', async ({ page, context }) => {
    const anaTab = await openAnaBeside(page, context, '/entrar')
    api.limitSignIns(900)
    await fillForm(page, 'bia@exemplo.com')
    await submitButton(page).click()
    await expect(notice(page)).toBeFocused()
    await letTheTabSettle(anaTab)
    await expectSignedIn(anaTab)
  })

  test('only the keyboard: reads the notice, goes back to the fields and signs in', async ({ page }) => {
    api.limitSignIns(900)
    await page.goto('/')
    await header(page).getByRole('link', { name: 'Entrar' }).focus()
    await page.keyboard.press('Enter')
    await expect(title(page)).toHaveText('Entrar')
    await expect(title(page)).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.type('ana@exemplo.com')
    await page.keyboard.press('Tab')
    await page.keyboard.type(PASSWORD)
    await page.keyboard.press('Enter')
    await expect(notice(page)).toBeFocused()

    api.liftSignInLimit()
    await page.keyboard.press('Shift+Tab')
    await expect(showButton(page)).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(passwordField(page)).toBeFocused()
    await page.keyboard.press('Enter')
    await expectSignedIn(page)
  })
})

test.describe('what the screen checks before sending', () => {
  for (const [email, password, label, message] of [
    ['', '', 'Seu e-mail', 'Escreva seu e-mail.'],
    ['ana@exemplo', '', 'Seu e-mail', 'O e-mail está incompleto. Escreva como neste exemplo: nome@exemplo.com'],
    ['ana@exemplo.com', '', 'Sua senha', 'Escreva sua senha.'],
  ] as const) {
    test(`"${email}" and "${password}": "${message}"`, async ({ page }) => {
      await page.goto('/entrar')
      await fillForm(page, email, password)
      await submitButton(page).click()
      const field = page.getByLabel(label)
      await expect(field).toBeFocused()
      await expect(field).toHaveAttribute('aria-invalid', 'true')
      await expect(page.getByText(message, { exact: true })).toBeVisible()
      await expect(field).toHaveAccessibleDescription(new RegExp(message))
      await expect(page.getByText('Escreva sua senha.')).toBeVisible()
      expect(api.receivedSignIns).toEqual([])
    })
  }
})

test.describe('sending', () => {
  test('the password is already hidden when it starts, and only one request goes out', async ({ page }) => {
    const release = api.holdSignIns()
    await page.goto('/entrar')
    await page.evaluate(() => {
      const realFetch = window.fetch
      window.fetch = (...request) => {
        const field = document.querySelector<HTMLInputElement>('input[autocomplete="current-password"]')
        if (field) document.title = field.type
        return realFetch(...request)
      }
    })
    await fillForm(page)
    await showButton(page).click()
    await expect(passwordField(page)).toHaveAttribute('type', 'text')
    await submitButton(page).dblclick()
    await passwordField(page).press('Enter')

    await expect(page.getByRole('status')).toHaveText('Entrando…')
    await expect(page).toHaveTitle('password')
    await expect(submitButton(page)).toBeEnabled()
    release()
    await expectSignedIn(page)
    expect(api.receivedSignIns).toHaveLength(1)
  })
})

test.describe('E01-REQ-08: nothing typed is lost', () => {
  test('without internet, then with the API down, and then with both back', async ({ page }) => {
    await page.goto('/entrar')
    await fillForm(page)
    await api.setOffline(true)
    await submitButton(page).click()
    await expect(page.getByRole('alert')).toHaveText(OFFLINE)
    await expectForm(page, 'ana@exemplo.com', PASSWORD)

    await api.setOffline(false)
    api.goDown()
    await submitButton(page).click()
    await expect(page.getByRole('alert')).toHaveText(SERVER)
    await expectForm(page, 'ana@exemplo.com', PASSWORD)

    api.comeBack()
    await submitButton(page).click()
    await expectSignedIn(page)
  })

  test('when the API never answers', async ({ page }) => {
    await page.clock.install()
    api.neverAnswerSignIns()
    await page.goto('/entrar')
    await fillForm(page)
    await submitButton(page).click()
    await expect(page.getByRole('status')).toHaveText('Entrando…')
    await page.clock.runFor(20_000)
    await expect(page.getByRole('alert')).toHaveText(SERVER)
    await expectForm(page, 'ana@exemplo.com', PASSWORD)
  })
})

test.describe('E01-REQ-05: a filled "Entrar" becomes empty', () => {
  test('when the person signs out in another tab', async ({ page, context }) => {
    const anaTab = await openAnaBeside(page, context, '/entrar')
    await fillForm(page)
    await signOutButton(anaTab).click()
    await expectSignedOut(anaTab)
    await expectForm(page, '', '')
    await expect(page).toHaveURL('/entrar')
  })

  test('when the person goes to another site and comes back', async ({ page }) => {
    await page.goto('/entrar')
    await fillForm(page)
    await page.goto('about:blank')
    await page.goBack()
    await expectForm(page, '', '')

    await fillForm(page)
    for (const type of ['pagehide', 'pageshow']) {
      await page.evaluate((name) => {
        window.dispatchEvent(new PageTransitionEvent(name, { persisted: true }))
      }, type)
    }
    await expectForm(page, '', '')
  })
})

test.describe('INV-2: only the keyboard', () => {
  test('signs out and signs in again', async ({ page }) => {
    api.openAccount('Ana Souza')
    await page.goto('/minhas-aulas')
    await expectSignedIn(page)
    await signOutButton(page).focus()
    await page.keyboard.press('Enter')
    await expect(title(page)).toHaveText('Você saiu da Jandaira')
    await expect(title(page)).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(title(page)).toHaveText('Entrar')
    await expect(title(page)).toBeFocused()

    await page.keyboard.press('Tab')
    await page.keyboard.type('ana@exemplo.com')
    await page.keyboard.press('Tab')
    await page.keyboard.type('Bola#73fin')
    await page.keyboard.press('Tab')
    await expect(showButton(page)).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(submitButton(page)).toBeFocused()
    await page.keyboard.press('Space')
    await expect(page.getByText(REFUSED)).toBeFocused()

    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(passwordField(page)).toBeFocused()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type(PASSWORD)
    await page.keyboard.press('Enter')
    await expectSignedIn(page)
  })

  test('Enter sends the form from the e-mail too', async ({ page }) => {
    await page.goto('/entrar')
    await fillForm(page)
    await emailField(page).press('Enter')
    await expectSignedIn(page)
  })
})
