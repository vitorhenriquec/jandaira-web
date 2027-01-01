import { expect, type Page, test } from '@playwright/test'
import { onlyTheMark, SimulatedApi } from './support/simulatedApi'

const VALID_PASSWORD = 'Bola#73fim'
const HIDDEN_REPETITION = 'Toque em Mostrar a senha, o botão do olho, para ver qual.'
const HIDDEN_DIFFERENCE = 'As duas senhas não são iguais. Toque em Mostrar a senha, o botão do olho, para comparar.'

// Só o olho aberto tem pupila, e só a regra certa tem o sinal de visto.
const PUPIL = 'path[d*="a3 3"]'
const CHECK_MARK = 'path[d^="M4 11.5"]'

const nameField = (page: Page) => page.getByLabel('Seu nome')
const emailField = (page: Page) => page.getByLabel('Seu e-mail')
const passwordField = (page: Page) => page.getByLabel('Crie uma senha')
const passwordAgainField = (page: Page) => page.getByLabel('Escreva a senha de novo')
const showButton = (page: Page) => page.getByRole('button', { name: 'Mostrar a senha' })
const hideButton = (page: Page) => page.getByRole('button', { name: 'Esconder a senha' })
const submitButton = (page: Page) => page.getByRole('button', { name: 'Criar conta' })

// Com o service worker ativo, alguns pedidos não passariam pela API simulada.
test.use({ serviceWorkers: 'block' })

let api: SimulatedApi

test.beforeEach(async ({ context }) => {
  api = await SimulatedApi.start(context)
})

const RULES = [
  'Pelo menos 10 caracteres',
  'Uma letra maiúscula, de A a Z',
  'Uma letra minúscula, de a a z',
  'Um número, de 0 a 9',
  'Um sinal, como ! ? @ # ou -',
  'Nenhum caractere repetido',
]
const ALL_MET = ['Certo', 'Certo', 'Certo', 'Certo', 'Certo', 'Certo']
const rulesOf = (page: Page) => page.locator('#regras-da-senha')

async function expectRules(page: Page, words: string[]) {
  const items = rulesOf(page).getByRole('listitem')
  await expect(items).toHaveCount(RULES.length)
  for (const [index, rule] of RULES.entries()) {
    await expect(items.nth(index)).toContainText(`${rule} ${words[index]}`)
    await expect(items.nth(index).locator(CHECK_MARK)).toHaveCount(words[index] === 'Certo' ? 1 : 0)
  }
  await expect(items.locator('svg')).toHaveCount(RULES.length)
}

/** O que falta na senha aparece só na caixa das regras, e nunca em uma frase abaixo do campo. */
async function expectNoPasswordMessage(page: Page) {
  const field = page.locator('.field').filter({ has: passwordField(page) })
  await expect(field.locator('.error-text')).toHaveCount(0)
}

async function fillForm(page: Page, password = VALID_PASSWORD, passwordAgain = password) {
  await nameField(page).fill('Ana Souza')
  await emailField(page).fill('ana@exemplo.com')
  await passwordField(page).fill(password)
  await passwordAgainField(page).fill(passwordAgain)
}

/** Na tela alta, a página não rola entre o apontar e o clicar; uma pessoa espera a rolagem, o teste não. */
async function avoidScrolling(page: Page) {
  const width = page.viewportSize()?.width ?? 320
  await page.setViewportSize({ width, height: 1600 })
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
    expect(stored).toEqual({ local: onlyTheMark, session: [], databases: [] })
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

  test('says in words that every field is required', async ({ page }) => {
    await page.goto('/criar-conta')
    const note = page.getByText('Preencha todos os campos.', { exact: true })
    await expect(note).toBeVisible()
    const noteTop = (await note.boundingBox())?.y ?? Infinity
    expect(noteTop).toBeLessThan((await nameField(page).boundingBox())?.y ?? 0)
    for (const field of [nameField(page), emailField(page), passwordField(page), passwordAgainField(page)]) {
      await expect(field).toHaveAttribute('aria-required', 'true')
    }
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

  test('refuses empty fields and puts the focus on the first one', async ({ page }) => {
    await page.goto('/criar-conta')
    await submitButton(page).click()

    await expect(nameField(page)).toBeFocused()
    await expect(nameField(page)).toHaveAttribute('aria-invalid', 'true')
    await expect(nameField(page)).toHaveAccessibleDescription(/Escreva seu nome\./)
    await expect(emailField(page)).toHaveAccessibleDescription(/Escreva seu e-mail\./)
    await expect(passwordField(page)).toHaveAccessibleDescription(/Pelo menos 10 caracteres Falta/)
    await expect(passwordAgainField(page)).toHaveAccessibleDescription('Escreva a senha de novo.')
    expect(api.receivedSignUps).toEqual([])
  })

  test('refuses an incomplete e-mail', async ({ page }) => {
    await page.goto('/criar-conta')
    await fillForm(page)
    await emailField(page).fill('ana@exemplo')
    // Com o mouse, o Firefox às vezes rola até o e-mail entre o apontar e o clicar, e o clique cai fora do botão.
    await emailField(page).press('Enter')

    await expect(emailField(page)).toBeFocused()
    await expect(emailField(page)).toHaveAccessibleDescription(
      /O e-mail está incompleto\. Escreva como neste exemplo: nome@exemplo\.com/,
    )
    expect(api.receivedSignUps).toEqual([])
  })
})

test.describe('E01-REQ-02 and E01-REQ-03: password rule', () => {
  const refused: [password: string, words: string[]][] = [
    ['Bola#73', ['Falta', 'Certo', 'Certo', 'Certo', 'Certo', 'Certo']],
    ['bola#73fim', ['Certo', 'Falta', 'Certo', 'Certo', 'Certo', 'Certo']],
    ['BOLA#73FIM', ['Certo', 'Certo', 'Falta', 'Certo', 'Certo', 'Certo']],
    ['Bola#sedfi', ['Certo', 'Certo', 'Certo', 'Falta', 'Certo', 'Certo']],
    ['Bolas73fim', ['Certo', 'Certo', 'Certo', 'Certo', 'Falta', 'Certo']],
    ['Bolas 73fi', ['Certo', 'Certo', 'Certo', 'Certo', 'Falta', 'Certo']],
    ['Bolaé73fim', ['Certo', 'Certo', 'Certo', 'Certo', 'Falta', 'Certo']],
    ['bolas73fim', ['Certo', 'Falta', 'Certo', 'Certo', 'Falta', 'Certo']],
    ['Bola#77fim', ['Certo', 'Certo', 'Certo', 'Certo', 'Certo', 'Repetiu']],
  ]

  for (const [password, words] of refused) {
    test(`refuses "${password}" and the rules say what is missing`, async ({ page }) => {
      await page.goto('/criar-conta')
      await fillForm(page, password)
      await submitButton(page).click()

      await expectRules(page, words)
      await expectNoPasswordMessage(page)
      await expect(passwordField(page)).toBeFocused()
      await expect(passwordField(page)).toHaveAttribute('aria-invalid', 'true')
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

  test('marks the field, without a message, when the person leaves it', async ({ page }) => {
    await page.goto('/criar-conta')
    await passwordField(page).fill('bola#73fim')
    await expect(passwordField(page)).not.toHaveAttribute('aria-invalid', 'true')
    await passwordField(page).press('Tab')
    await expect(passwordField(page)).toHaveAttribute('aria-invalid', 'true')
    await expectNoPasswordMessage(page)
  })
})

test.describe('E01-REQ-03: the rules change at each letter', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/criar-conta')
  })

  test('while the person types and erases', async ({ page }) => {
    await expectRules(page, ['Falta', 'Falta', 'Falta', 'Falta', 'Falta', 'Falta'])
    await expect(page.locator('.error-text')).toHaveCount(0)

    await passwordField(page).pressSequentially('B')
    await expectRules(page, ['Falta', 'Certo', 'Falta', 'Falta', 'Falta', 'Certo'])
    await passwordField(page).pressSequentially('ola#73')
    await expectRules(page, ['Falta', 'Certo', 'Certo', 'Certo', 'Certo', 'Certo'])
    await passwordField(page).pressSequentially('fim')
    await expectRules(page, ALL_MET)

    await passwordField(page).press('Home')
    await passwordField(page).press('Delete')
    await expect(passwordField(page)).toHaveValue('ola#73fim')
    await expectRules(page, ['Falta', 'Falta', 'Certo', 'Certo', 'Certo', 'Certo'])
    await expect(page.locator('.error-text')).toHaveCount(0)
  })

  test('also when the password is pasted', async ({ page }) => {
    await nameField(page).fill('Bola#77fim')
    await nameField(page).press('ControlOrMeta+a')
    await nameField(page).press('ControlOrMeta+x')
    await passwordField(page).press('ControlOrMeta+v')
    await expect(passwordField(page)).toHaveValue('Bola#77fim')
    await expectRules(page, ['Certo', 'Certo', 'Certo', 'Certo', 'Certo', 'Repetiu'])
  })

  test('red for what is missing and green for what is right', async ({ page }) => {
    const RED = 'rgb(179, 38, 30)'
    const GREEN = 'rgb(27, 110, 60)'
    await passwordField(page).fill('Bola#77')
    for (const [index, color] of [RED, GREEN, GREEN, GREEN, GREEN, RED].entries()) {
      const rule = rulesOf(page).getByRole('listitem').nth(index)
      await expect(rule.locator('svg')).toHaveCSS('color', color)
      await expect(rule.locator('.password-rule-state')).toHaveCSS('color', color)
    }
  })

  test('INV-2: tied to the field and never announced at each letter', async ({ page }) => {
    await passwordField(page).pressSequentially('Bola#77')
    await expect(passwordField(page)).toHaveAccessibleDescription(
      /Pelo menos 10 caracteres Falta.*Uma letra maiúscula, de A a Z Certo.*Nenhum caractere repetido Repetiu/,
    )
    const liveRegion = page.locator('[aria-live], [role="status"], [role="alert"], [role="log"], output')
    await expect(liveRegion.filter({ has: rulesOf(page) })).toHaveCount(0)
    await expect(rulesOf(page).locator('[aria-live], [role="status"], [role="alert"], [role="log"], output')).toHaveCount(0)
  })
})

test.describe('E01-REQ-03: the repeated character', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/criar-conta')
  })

  test('is named only while the password is visible', async ({ page }) => {
    await passwordField(page).fill('Bola#77fim')
    await passwordField(page).press('Tab')
    await expect(page.getByText(HIDDEN_REPETITION, { exact: true })).toBeVisible()
    await expect(page.locator('body')).not.toContainText('7')
    await expect(passwordField(page)).not.toHaveAccessibleDescription(/7/)
    expect(await page.locator('[aria-label*="7"], [title*="7"]').count()).toBe(0)

    await showButton(page).click()
    await expect(page.getByText('Você repetiu: 7', { exact: true })).toBeVisible()
    await expect(page.getByText(HIDDEN_REPETITION)).toHaveCount(0)

    await hideButton(page).click()
    await expect(page.getByText(HIDDEN_REPETITION, { exact: true })).toBeVisible()
    await expect(page.getByText('Você repetiu')).toHaveCount(0)
  })

  for (const [password, message] of [
    ['Boola#77fi', 'Você repetiu: o 7'],
    ['Bo la #73f', 'Você repetiu: espaço'],
  ] as const) {
    test(`"${password}" says "${message}"`, async ({ page }) => {
      await showButton(page).click()
      await passwordField(page).fill(password)
      await passwordField(page).press('Tab')
      await expect(page.getByText(message, { exact: true })).toBeVisible()
    })
  }

  test('found only by the API stays in the rules, without an empty explanation', async ({ page }) => {
    const refused = ['Certo', 'Certo', 'Certo', 'Certo', 'Certo', 'Repetiu']
    api.refuseSignUps(422, [{ field: 'password', code: 'REPEATED_CHARACTER' }])
    await fillForm(page)
    await submitButton(page).click()
    await expectRules(page, refused)
    await expect(page.locator('.password-rule-hint')).toHaveCount(0)

    await showButton(page).click()
    await expect(hideButton(page)).toBeFocused()
    await expectRules(page, refused)
    await expect(passwordField(page)).toHaveAttribute('aria-invalid', 'true')
    await expect(page.locator('.password-rule-hint')).toHaveCount(0)
  })
})

test.describe('the eye that shows and hides the password', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/criar-conta')
  })

  async function expectPasswordsOfType(page: Page, type: 'text' | 'password') {
    await expect(passwordField(page)).toHaveAttribute('type', type)
    await expect(passwordAgainField(page)).toHaveAttribute('type', type)
  }

  test('show and hide the two passwords together, and send nothing', async ({ page }) => {
    await fillForm(page)
    await expectPasswordsOfType(page, 'password')
    await expect(showButton(page).locator(PUPIL)).toHaveCount(0)

    await showButton(page).click()
    await expectPasswordsOfType(page, 'text')
    await expect(hideButton(page).locator(PUPIL)).toHaveCount(1)
    await expectFormIntact(page)

    await hideButton(page).click()
    await expectPasswordsOfType(page, 'password')
    await expectFormIntact(page)
    expect(api.receivedSignUps).toEqual([])
  })

  test('is explained when the mouse is over it', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Tela de toque não tem mouse')
    const tooltip = page.locator('.tooltip')
    await expect(tooltip).toBeHidden()
    await showButton(page).hover()
    await expect(tooltip).toBeVisible()
    await expect(tooltip).toHaveText('Mostrar a senha')

    await showButton(page).click()
    await expect(tooltip).toHaveText('Esconder a senha')
    await nameField(page).hover()
    await expect(tooltip).toBeHidden()
  })

  test('is explained when the keyboard reaches it, without covering the label', async ({ page }) => {
    await passwordField(page).focus()
    await page.keyboard.press('Tab')
    const tooltip = page.locator('.tooltip')
    const labelEnd = await page.getByText('Crie uma senha', { exact: true }).evaluate((element) => {
      const text = document.createRange()
      text.selectNodeContents(element)
      return text.getBoundingClientRect().right
    })
    for (const name of ['Mostrar a senha', 'Esconder a senha']) {
      await expect(tooltip).toBeVisible()
      await expect(tooltip).toHaveText(name)
      expect((await tooltip.boundingBox())?.x).toBeGreaterThan(labelEnd)
      await page.keyboard.press('Space')
    }
  })

  test('has an explanation that Esc closes, and that comes back', async ({ page, isMobile }) => {
    const tooltip = page.locator('.tooltip')
    await passwordField(page).focus()
    await page.keyboard.press('Tab')
    await expect(tooltip).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(tooltip).toBeHidden()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    await expect(tooltip).toBeVisible()
    if (isMobile) return

    await nameField(page).focus()
    await showButton(page).hover()
    await expect(tooltip).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(tooltip).toBeHidden()
  })

  test('is inside the field, and a long password does not go under it', async ({ page }) => {
    const field = await passwordField(page).boundingBox()
    const eye = await showButton(page).boundingBox()
    if (!field || !eye) throw new Error('O campo e o olho precisam estar na tela')
    expect(eye.width).toBeGreaterThanOrEqual(44)
    expect(eye.x).toBeGreaterThan(field.x)
    expect(eye.x + eye.width).toBeLessThanOrEqual(field.x + field.width)
    expect(eye.y).toBeGreaterThanOrEqual(field.y)
    expect(eye.y + eye.height).toBeLessThanOrEqual(field.y + field.height)
    const padding = await passwordField(page).evaluate((input) => parseFloat(getComputedStyle(input).paddingRight))
    expect(padding).toBeGreaterThanOrEqual(eye.width)
  })

  test('work on the first touch, even when an error appears', async ({ page }) => {
    await avoidScrolling(page)
    await fillForm(page, VALID_PASSWORD, 'Bola#73fin')
    await expect(page.locator('.error-text')).toHaveCount(0)
    await showButton(page).hover()
    await page.mouse.down()
    await expect(page.locator('.error-text')).toBeVisible()
    await page.mouse.up()
    await expectPasswordsOfType(page, 'text')
  })

  test('work on the first touch with a password that breaks the rule', async ({ page, isMobile }) => {
    await avoidScrolling(page)
    await passwordField(page).fill('bola#73fim')
    if (isMobile) await showButton(page).tap()
    else await showButton(page).click()
    await expectPasswordsOfType(page, 'text')
    await expect(passwordField(page)).toHaveAttribute('aria-invalid', 'true')
  })

  test('change the message about different passwords', async ({ page }) => {
    await fillForm(page, VALID_PASSWORD, 'Bola#73fin')
    await submitButton(page).click()
    await expect(passwordAgainField(page)).toHaveAccessibleDescription(HIDDEN_DIFFERENCE)
    await showButton(page).click()
    await expect(passwordAgainField(page)).toHaveAccessibleDescription('As duas senhas não são iguais.')
    await hideButton(page).click()
    await expect(passwordAgainField(page)).toHaveAccessibleDescription(HIDDEN_DIFFERENCE)
    expect(api.receivedSignUps).toEqual([])
  })

  test('do not let the phone keyboard change the visible password', async ({ page }) => {
    await showButton(page).click()
    for (const field of [passwordField(page), passwordAgainField(page)]) {
      await expect(field).toHaveAttribute('autocapitalize', 'none')
      await expect(field).toHaveAttribute('autocorrect', 'off')
      await expect(field).toHaveAttribute('spellcheck', 'false')
    }
    await expect(nameField(page)).toHaveAttribute('autocapitalize', 'words')
  })

  test('the password is already hidden when the sending starts', async ({ page }) => {
    await page.evaluate(() => {
      const realFetch = window.fetch
      window.fetch = (...request) => {
        const fields = [...document.querySelectorAll<HTMLInputElement>('input[autocomplete="new-password"]')]
        if (fields.length > 0) document.title = fields.map(({ type }) => type).join(' ')
        return realFetch(...request)
      }
    })
    const release = api.holdSignUps()
    await fillForm(page)
    await showButton(page).click()
    await submitButton(page).click()
    await expect(page.getByRole('status')).toHaveText('Criando sua conta…')
    await expect(page).toHaveTitle('password password')
    await expectFormIntact(page)
    release()
    await expectSignedIn(page)
  })

  test('the password is also hidden when the form has an error', async ({ page }) => {
    await fillForm(page, VALID_PASSWORD, 'Bola#73fin')
    await showButton(page).click()
    await passwordAgainField(page).press('Enter')
    await expectPasswordsOfType(page, 'password')
    await expect(passwordAgainField(page)).toHaveAccessibleDescription(HIDDEN_DIFFERENCE)
  })

  test('the password is hidden again when the person comes back', async ({ page }) => {
    await showButton(page).click()
    await expectPasswordsOfType(page, 'text')
    await page.getByRole('link', { name: /^Jandaira/ }).click()
    await expect(page).toHaveURL('/')
    await page.getByRole('banner').getByRole('link', { name: 'Criar conta' }).click()
    await expectPasswordsOfType(page, 'password')
    await expect(showButton(page)).toBeVisible()
  })
})

test.describe('E01-REQ-30: the password twice', () => {
  for (const [passwordAgain, message] of [
    ['Bola#73fin', HIDDEN_DIFFERENCE],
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
  await expect(page.getByRole('button', { name: 'Entrar com este e-mail' })).toBeVisible()
  await expectFormIntact(page)
})

test('E01-REQ-04: offers "Entrar com este e-mail" only for an e-mail that has an account', async ({ page }) => {
  api.refuseSignUps(409, [{ field: 'email', code: 'ALREADY_USED' }])
  const signInWithEmail = page.getByRole('button', { name: 'Entrar com este e-mail' })
  await page.goto('/criar-conta')
  await submitButton(page).click()
  await expect(emailField(page)).toHaveAccessibleDescription(/Escreva seu e-mail\./)
  await expect(signInWithEmail).toHaveCount(0)

  await fillForm(page)
  await submitButton(page).click()
  await expect(emailField(page)).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(signInWithEmail).toBeFocused()

  await emailField(page).fill('outra@exemplo.com')
  await expect(signInWithEmail).toHaveCount(0)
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
  await expect(passwordField(page)).toHaveAccessibleDescription(/Um sinal, como ! \? @ # ou - Falta/)
})

test('says that it could not go on when the API refuses with an unknown code', async ({ page }) => {
  api.refuseSignUps(422, [{ field: 'password', code: 'A_NEW_CODE' }])
  await page.goto('/criar-conta')
  await fillForm(page)
  await submitButton(page).click()
  await expect(page.getByRole('alert')).toContainText('Não conseguimos falar com a Jandaira.')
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

test.describe('E01-REQ-32: too many sign-ups in the network', () => {
  const SERVER =
    'Não conseguimos falar com a Jandaira. O que você escreveu está aqui. Tente de novo em alguns minutos.'
  const accountsNotice = (wait: string) => `Muitas contas foram criadas nesta rede. Espere ${wait} e tente de novo.`
  const attemptsNotice = (wait: string) => `Foram muitas tentativas. Espere ${wait} e tente de novo.`
  const notice = (page: Page, text: string) => page.getByText(text, { exact: true })
  const anyNotice = (page: Page) => page.getByText(/Espere .* e tente de novo\./)

  for (const [reason, limit, text] of [
    ['the accounts', 'ACCOUNTS', accountsNotice('10 minutos')],
    ['the used e-mails', 'USED_EMAILS', attemptsNotice('10 minutos')],
    ['a limit that the answer does not say', undefined, attemptsNotice('10 minutos')],
  ] as const) {
    test.describe(reason, () => {
      test.beforeEach(async ({ page }) => {
        api.limitSignUps(limit, 550)
        await page.goto('/criar-conta')
        await fillForm(page)
        await showButton(page).click()
        await submitButton(page).click()
        await expect(notice(page, text)).toBeFocused()
      })

      test('the notice keeps what was typed, with the password hidden, and accepts the form later', async ({ page }) => {
        await expectFormIntact(page)
        await expect(passwordField(page)).toHaveAttribute('type', 'password')
        await expect(passwordAgainField(page)).toHaveAttribute('type', 'password')
        await expect(page).toHaveURL('/criar-conta')
        await expect(submitButton(page)).toBeEnabled()
        await expect(submitButton(page)).not.toHaveAttribute('aria-disabled')

        api.liftSignUpLimit()
        await submitButton(page).click()
        await expectSignedIn(page)
        const sent = { name: 'Ana Souza', email: 'ana@exemplo.com', password: VALID_PASSWORD }
        expect(api.receivedSignUps).toEqual([sent, sent])
      })

      test('INV-2: the notice is outside any live region, and no field is invalid', async ({ page }) => {
        const element = notice(page, text)
        expect(await element.evaluate((found) => found.tagName)).toBe('P')
        expect(await element.evaluate((found) => found.closest('[role], [aria-live], output'))).toBeNull()
        await expect(page.getByRole('alert')).toHaveText('')
        await expect(page.getByRole('status')).toHaveText('')
        for (const field of [nameField(page), emailField(page), passwordField(page), passwordAgainField(page)]) {
          await expect(field).not.toHaveAttribute('aria-invalid', 'true')
        }
      })
    })
  }

  test('INV-2: trying again takes the focus back to the notice, with the new minutes', async ({ page }) => {
    await page.goto('/criar-conta')
    await fillForm(page)
    for (const [limit, seconds, text] of [
      ['ACCOUNTS', 3600, accountsNotice('60 minutos')],
      ['ACCOUNTS', 3600, accountsNotice('60 minutos')],
      ['USED_EMAILS', 900, attemptsNotice('15 minutos')],
      ['USED_EMAILS', 40, attemptsNotice('1 minuto')],
    ] as const) {
      api.limitSignUps(limit, seconds)
      await submitButton(page).click()
      await expect(notice(page, text)).toBeFocused()
      await expect(anyNotice(page)).toHaveCount(1)
    }
  })

  test('a field outside the rule, or already used, takes the place of the notice', async ({ page }) => {
    api.limitSignUps('ACCOUNTS', 550)
    await page.goto('/criar-conta')
    await fillForm(page)
    await submitButton(page).click()
    await expect(anyNotice(page)).toBeFocused()

    api.refuseSignUps(409, [{ field: 'email', code: 'ALREADY_USED' }])
    await submitButton(page).click()
    await expect(emailField(page)).toBeFocused()
    await expect(anyNotice(page)).toHaveCount(0)

    api.limitSignUps('ACCOUNTS', 550)
    await submitButton(page).click()
    await expect(anyNotice(page)).toBeFocused()
    await expect(emailField(page)).not.toHaveAttribute('aria-invalid', 'true')
  })

  test('without knowing how long, the screen says the server failed', async ({ page }) => {
    api.limitSignUps('ACCOUNTS')
    await page.goto('/criar-conta')
    await fillForm(page)
    await submitButton(page).click()
    await expect(page.getByRole('alert')).toHaveText(SERVER)
    await expect(anyNotice(page)).toHaveCount(0)
    await expectFormIntact(page)
  })

  test('only the keyboard: reads the notice, goes back to the fields and creates the account', async ({ page }) => {
    api.limitSignUps('ACCOUNTS', 550)
    await page.goto('/criar-conta')
    await fillForm(page)
    await passwordAgainField(page).press('Enter')
    await expect(anyNotice(page)).toBeFocused()

    await page.keyboard.press('Tab')
    await expect(submitButton(page)).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(passwordAgainField(page)).toBeFocused()
    api.liftSignUpLimit()
    await page.keyboard.press('Enter')
    await expectSignedIn(page)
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
  await avoidScrolling(page)
  await page.goto('/criar-conta')
  await fillForm(page)
  // A segunda senha fica por último: o erro dela só aparece quando o campo perde o foco.
  await passwordAgainField(page).fill('Bola#73fin')
  await expect(page.locator('.error-text')).toHaveCount(0)
  const before = await submitButton(page).boundingBox()
  await submitButton(page).hover()
  await page.mouse.down()
  expect(await submitButton(page).boundingBox()).toEqual(before)
  await page.mouse.up()
  await expect(page.getByText(HIDDEN_DIFFERENCE)).toBeVisible()
})

test.describe('INV-2: only the keyboard', () => {
  test('completes the sign-up', async ({ page }) => {
    await page.goto('/criar-conta')
    await page.getByRole('banner').getByRole('link', { name: 'Entrar' }).focus()
    for (const text of ['Ana Souza', 'ana@exemplo.com', VALID_PASSWORD]) {
      await page.keyboard.press('Tab')
      await page.keyboard.type(text)
    }
    await page.keyboard.press('Tab')
    await expect(showButton(page)).toBeFocused()
    await page.keyboard.press('Space')
    await expect(hideButton(page)).toBeFocused()
    await expect(passwordField(page)).toHaveAttribute('type', 'text')
    await page.keyboard.press('Enter')
    await expect(showButton(page)).toBeFocused()
    await expect(passwordField(page)).toHaveAttribute('type', 'password')
    await page.keyboard.press('Tab')
    await page.keyboard.type(VALID_PASSWORD)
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
