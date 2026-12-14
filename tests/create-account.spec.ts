import { expect, type Page, test } from '@playwright/test'
import { SimulatedApi } from './support/simulatedApi'

const VALID_PASSWORD = 'Bola#73fim'

const nameField = (page: Page) => page.getByLabel('Seu nome')
const emailField = (page: Page) => page.getByLabel('Seu e-mail')
const passwordField = (page: Page) => page.getByLabel('Crie uma senha')
const passwordAgainField = (page: Page) => page.getByLabel('Escreva a senha de novo')
const submitButton = (page: Page) => page.getByRole('button', { name: 'Criar conta' })

// Com o service worker ativo, alguns pedidos não passariam pela API simulada.
test.use({ serviceWorkers: 'block' })

let api: SimulatedApi

test.beforeEach(async ({ page }) => {
  api = await SimulatedApi.start(page)
})

async function fillForm(page: Page, password = VALID_PASSWORD, passwordAgain = password) {
  await nameField(page).fill('Ana Souza')
  await emailField(page).fill('ana@exemplo.com')
  await passwordField(page).fill(password)
  await passwordAgainField(page).fill(passwordAgain)
}

async function expectFormIntact(page: Page) {
  await expect(nameField(page)).toHaveValue('Ana Souza')
  await expect(emailField(page)).toHaveValue('ana@exemplo.com')
  await expect(passwordField(page)).toHaveValue(VALID_PASSWORD)
  await expect(passwordAgainField(page)).toHaveValue(VALID_PASSWORD)
}

async function expectSignedIn(page: Page) {
  await expect(page).toHaveURL('/minhas-aulas')
  await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()
}

test.describe('E01-REQ-01: create the account', () => {
  test('goes from the home page to "Minhas aulas"', async ({ page, context }) => {
    await page.goto('/')
    await page.getByRole('banner').getByRole('link', { name: 'Criar conta' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Criar conta' })).toBeFocused()
    await fillForm(page)
    await submitButton(page).click()

    await expectSignedIn(page)
    await expect(page.getByRole('heading', { level: 1, name: 'Minhas aulas' })).toBeFocused()
    expect(api.receivedSignUps).toEqual([{ name: 'Ana Souza', email: 'ana@exemplo.com', password: VALID_PASSWORD }])
    expect(api.receivedHeaders[0]).toHaveProperty('x-jandaira-request')
    const stored = await page.evaluate(async () => ({
      local: { ...localStorage },
      session: Object.entries(sessionStorage).filter(([key]) => !key.startsWith('react-router')),
      databases: (await indexedDB.databases()).map(({ name }) => name),
    }))
    expect(stored).toEqual({ local: {}, session: [], databases: [] })
    expect(await context.cookies()).toEqual([])
  })

  test('warns about the name and the e-mail before the person writes them', async ({ page }) => {
    await page.goto('/criar-conta')
    await expect(nameField(page)).toHaveAccessibleDescription('É o nome que aparece nas aulas que você publicar.')
    await expect(emailField(page)).toHaveAccessibleDescription(
      'Confira com calma. Não dá para corrigir o e-mail depois.',
    )
    await expect(passwordField(page)).toHaveAccessibleDescription(/A senha precisa ter:.*Pelo menos 10 caracteres/)
  })

  test('asks only for name, e-mail and password', async ({ page }) => {
    await page.goto('/criar-conta')
    const fields = page.locator('input, select, textarea')
    expect(await fields.evaluateAll((all) => all.map((field) => field.getAttribute('autocomplete')))).toEqual([
      'name',
      'email',
      'new-password',
      'new-password',
    ])
  })

  test('the header leads to "Minhas aulas" when the account is open', async ({ page }) => {
    api.openAccount('Ana Souza')
    await page.goto('/')
    const header = page.getByRole('banner')
    await header.getByRole('link', { name: 'Minhas aulas' }).click()
    await expectSignedIn(page)
    await expect(header.getByRole('link', { name: 'Criar conta' })).toHaveCount(0)
  })

  test('"Criar conta" leads to "Minhas aulas" when the account is open', async ({ page }) => {
    api.openAccount('Ana Souza')
    await page.goto('/criar-conta')
    await expectSignedIn(page)
  })

  test('"Minhas aulas" leads to the home page when no account is open', async ({ page }) => {
    await page.goto('/minhas-aulas')
    await expect(page).toHaveURL('/')
    await expect(page.getByRole('banner').getByRole('link', { name: 'Criar conta' })).toBeVisible()
  })

  test('refuses empty fields and puts the focus on the first one', async ({ page }) => {
    await page.goto('/criar-conta')
    await submitButton(page).click()

    await expect(nameField(page)).toBeFocused()
    await expect(nameField(page)).toHaveAttribute('aria-invalid', 'true')
    await expect(nameField(page)).toHaveAccessibleDescription(/Escreva seu nome\./)
    await expect(emailField(page)).toHaveAccessibleDescription(/Escreva seu e-mail\./)
    await expect(passwordField(page)).toHaveAccessibleDescription(/Crie uma senha\./)
    await expect(passwordAgainField(page)).toHaveAccessibleDescription('Escreva a senha de novo.')
    expect(api.receivedSignUps).toEqual([])
  })

  test('refuses an incomplete e-mail', async ({ page }) => {
    await page.goto('/criar-conta')
    await fillForm(page)
    await emailField(page).fill('ana@exemplo')
    await submitButton(page).click()

    await expect(emailField(page)).toBeFocused()
    await expect(emailField(page)).toHaveAccessibleDescription(
      /O e-mail está incompleto\. Escreva como neste exemplo: nome@exemplo\.com/,
    )
    expect(api.receivedSignUps).toEqual([])
  })
})

test.describe('E01-REQ-02 and E01-REQ-03: password rule', () => {
  const refused = [
    ['Bola#73', 'Na senha, falta mais 3 caracteres.'],
    ['bola#73fim', 'Na senha, falta uma letra maiúscula.'],
    ['BOLA#73FIM', 'Na senha, falta uma letra minúscula.'],
    ['Bola#sedfi', 'Na senha, falta um número.'],
    ['Bolas73fim', 'Na senha, falta um sinal.'],
    ['Bolas 73fi', 'Na senha, falta um sinal.'],
    ['Bolaé73fim', 'Na senha, falta um sinal.'],
    ['bolas73fim', 'Na senha, falta uma letra maiúscula e um sinal.'],
    ['Bola#77fim', 'Há caractere repetido.'],
  ] as const

  for (const [password, message] of refused) {
    test(`refuses "${password}" saying only what is missing`, async ({ page }) => {
      await page.goto('/criar-conta')
      await fillForm(page, password)
      await submitButton(page).click()

      await expect(page.getByText(message, { exact: true })).toBeVisible()
      await expect(passwordField(page)).toBeFocused()
      expect(api.receivedSignUps).toEqual([])
    })
  }

  for (const password of ['Aa#73bcdef', 'Bolaé#73 fim']) {
    test(`accepts "${password}"`, async ({ page }) => {
      await page.goto('/criar-conta')
      await fillForm(page, password)
      await submitButton(page).click()
      await expectSignedIn(page)
    })
  }

  test('says what is missing when the person leaves the field', async ({ page }) => {
    await page.goto('/criar-conta')
    await passwordField(page).fill('bola#73fim')
    await expect(page.getByText('Na senha, falta')).toHaveCount(0)
    await passwordField(page).press('Tab')
    await expect(page.getByText('Na senha, falta uma letra maiúscula.', { exact: true })).toBeVisible()
  })
})

test.describe('E01-REQ-30: the password twice', () => {
  for (const [passwordAgain, message] of [
    ['Bola#73fin', 'As duas senhas não são iguais.'],
    ['', 'Escreva a senha de novo.'],
  ] as const) {
    test(`refuses "${passwordAgain}" as the second password`, async ({ page }) => {
      await page.goto('/criar-conta')
      await fillForm(page, VALID_PASSWORD, passwordAgain)
      await submitButton(page).click()

      await expect(passwordAgainField(page)).toBeFocused()
      await expect(passwordAgainField(page)).toHaveAccessibleDescription(message)
      expect(api.receivedSignUps).toEqual([])
    })
  }
})

test('E01-REQ-04: says that the e-mail already has an account', async ({ page }) => {
  api.refuseSignUps(409, [{ field: 'email', code: 'ALREADY_USED' }])
  await page.goto('/criar-conta')
  await fillForm(page)
  await submitButton(page).click()

  await expect(emailField(page)).toBeFocused()
  await expect(emailField(page)).toHaveAccessibleDescription(/Já existe uma conta com este e-mail\./)
  await expectFormIntact(page)
})

test('shows in words what only the API refused', async ({ page }) => {
  api.refuseSignUps(422, [
    { field: 'name', code: 'INVALID_CHARACTER' },
    { field: 'password', code: 'MISSING_SYMBOL' },
  ])
  await page.goto('/criar-conta')
  await fillForm(page)
  await submitButton(page).click()

  await expect(nameField(page)).toBeFocused()
  await expect(nameField(page)).toHaveAccessibleDescription(/Há um caractere que não podemos guardar\./)
  await expect(passwordField(page)).toHaveAccessibleDescription(/Na senha, falta um sinal\./)
})

test.describe('E01-REQ-08: nothing typed is lost', () => {
  const OFFLINE =
    'Sem internet, não dá para continuar. O que você escreveu está aqui. Tente de novo quando a internet voltar.'
  const SERVER =
    'Não conseguimos falar com a Jandaira. O que você escreveu está aqui. Tente de novo em alguns minutos.'

  test('without internet, and then with it back', async ({ page }) => {
    await page.goto('/criar-conta')
    await fillForm(page)
    await api.setOffline(true)
    await submitButton(page).click()
    await expect(page.getByRole('alert')).toHaveText(OFFLINE)
    await expectFormIntact(page)

    await api.setOffline(false)
    await submitButton(page).click()
    await expectSignedIn(page)
  })

  test('with the API down, and then with it back', async ({ page }) => {
    api.goDown()
    await page.goto('/criar-conta')
    await fillForm(page)
    await submitButton(page).click()
    await expect(page.getByRole('alert')).toHaveText(SERVER)
    await expectFormIntact(page)

    api.comeBack()
    await submitButton(page).click()
    await expectSignedIn(page)
  })

  test('when the API never answers', async ({ page }) => {
    await page.clock.install()
    api.neverAnswerSignUps()
    await page.goto('/criar-conta')
    await fillForm(page)
    await submitButton(page).click()
    await expect(page.getByRole('status')).toHaveText('Criando sua conta…')
    await page.clock.runFor(20_000)
    await expect(page.getByRole('alert')).toHaveText(SERVER)
    await expectFormIntact(page)
  })

  test('"Minhas aulas" says that the API did not answer', async ({ page }) => {
    api.goDown()
    await page.goto('/minhas-aulas')
    await expect(page.getByRole('alert')).toHaveText(
      'Não conseguimos falar com a Jandaira. Tente de novo em alguns minutos.',
    )
  })
})

test('sends only once, even with several clicks', async ({ page }) => {
  const release = api.holdSignUps()
  await page.goto('/criar-conta')
  await fillForm(page)
  await submitButton(page).dblclick()
  await passwordField(page).press('Enter')
  await expect(page.getByRole('status')).toHaveText('Criando sua conta…')
  await expect(submitButton(page)).toBeEnabled()
  release()
  await expectSignedIn(page)
  expect(api.receivedSignUps).toHaveLength(1)
})

test('the button does not run away from the pointer', async ({ page }) => {
  await page.goto('/criar-conta')
  await fillForm(page)
  // A senha fica por último: o erro dela só aparece quando o campo perde o foco.
  await passwordField(page).fill('bola#73fim')
  await expect(page.getByText('Na senha, falta')).toHaveCount(0)
  await submitButton(page).scrollIntoViewIfNeeded()
  const before = await submitButton(page).boundingBox()
  await submitButton(page).hover()
  await page.mouse.down()
  expect(await submitButton(page).boundingBox()).toEqual(before)
  await page.mouse.up()
  await expect(page.getByText('Na senha, falta uma letra maiúscula.')).toBeVisible()
})

test.describe('INV-2: only the keyboard', () => {
  test('completes the sign-up', async ({ page }) => {
    await page.goto('/criar-conta')
    await page.getByRole('link', { name: /^Jandaira/ }).focus()
    for (const text of ['Ana Souza', 'ana@exemplo.com', VALID_PASSWORD, VALID_PASSWORD]) {
      await page.keyboard.press('Tab')
      await page.keyboard.type(text)
    }
    await page.keyboard.press('Tab')
    await expect(submitButton(page)).toBeFocused()
    await page.keyboard.press('Space')
    await expectSignedIn(page)
  })

  for (const label of ['Seu nome', 'Seu e-mail', 'Crie uma senha', 'Escreva a senha de novo']) {
    test(`Enter sends the form from "${label}"`, async ({ page }) => {
      await page.goto('/criar-conta')
      await fillForm(page)
      await page.getByLabel(label).press('Enter')
      await expectSignedIn(page)
    })
  }
})
