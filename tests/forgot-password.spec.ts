import { expect, type Page, test } from '@playwright/test'
import { SimulatedApi } from './support/simulatedApi'

const PASSWORD = 'Bola#73fim'
const NEW_PASSWORD = 'Nuvem#82kt'
const CODE = '482913'
const GONE_TEXT = 'Código inválido. Toque em "Enviar outro código" e use o número da mensagem mais nova.'
const OFFLINE =
  'Sem internet, não dá para continuar. O que você escreveu está aqui. Tente de novo quando a internet voltar.'
const SERVER =
  'Não conseguimos falar com a Jandaira. O que você escreveu está aqui. Tente de novo em alguns minutos.'

const title = (page: Page) => page.getByRole('heading', { level: 1 })
const emailField = (page: Page) => page.getByLabel('Seu e-mail')
const codeField = (page: Page) => page.getByLabel('Código', { exact: true })
const sendCodeButton = (page: Page) => page.getByRole('button', { name: 'Enviar o código' })
const continueButton = (page: Page) => page.getByRole('button', { name: 'Continuar' })
const anotherCodeButton = (page: Page) => page.getByRole('button', { name: 'Enviar outro código' })
const newPasswordField = (page: Page) => page.getByLabel('Crie uma senha')
const passwordAgainField = (page: Page) => page.getByLabel('Escreva a senha de novo')
const changeButton = (page: Page) => page.getByRole('button', { name: 'Trocar a senha' })

// Com o service worker ativo, alguns pedidos não passariam pela API simulada.
test.use({ serviceWorkers: 'block' })

let api: SimulatedApi

test.beforeEach(async ({ context }) => {
  api = await SimulatedApi.start(context)
  api.registerAccount('ana@exemplo.com', PASSWORD, 'Ana Souza')
  api.addResetCode('ana@exemplo.com', CODE)
})

/** "Entrar", com o e-mail escrito, e o toque em "Esqueci a senha". */
async function openFromSignIn(page: Page, email = 'ana@exemplo.com') {
  await page.goto('/entrar')
  await expect(page.getByRole('banner').getByRole('link', { name: 'Criar conta' })).toBeVisible()
  await emailField(page).fill(email)
  await page.getByRole('link', { name: 'Esqueci a senha' }).click()
  await expect(title(page)).toHaveText('Esqueci a senha')
}

async function askCode(page: Page, email = 'ana@exemplo.com') {
  await openFromSignIn(page, email)
  await sendCodeButton(page).click()
  await expect(title(page)).toHaveText('Digite o código')
}

async function typeRightCode(page: Page) {
  await askCode(page)
  await codeField(page).fill(CODE)
  await continueButton(page).click()
  await expect(title(page)).toHaveText('Crie outra senha')
}

async function fillNewPassword(page: Page, password = NEW_PASSWORD) {
  await newPasswordField(page).fill(password)
  await passwordAgainField(page).fill(password)
}

const bodiesTo = (path: string) =>
  api.receivedPasswordResets.filter(({ url }) => new URL(url).pathname === path).map(({ body }) => body)

test.describe('E01-REQ-18: "Esqueci a senha"', () => {
  test('"Entrar" brings "Esqueci a senha", and the screen opens with the e-mail typed there', async ({ page }) => {
    await openFromSignIn(page)
    await expect(page).toHaveURL('/esqueci-a-senha')
    await expect(page).toHaveTitle('Esqueci a senha | Jandaira')
    await expect(title(page)).toBeFocused()
    await expect(emailField(page)).toHaveValue('ana@exemplo.com')
    await expect(
      page.getByText('Escreva o e-mail da sua conta. Vamos enviar um código de 6 números para você criar outra senha.'),
    ).toBeVisible()
    await expect(page.getByRole('contentinfo')).toContainText('Iniciativa independente, sem vínculo com o governo.')
  })

  test('"Enviar o código" sends the e-mail only in the body, and the code screen shows it', async ({ page }) => {
    await askCode(page, ' ana@exemplo.com ')
    await expect(title(page)).toBeFocused()
    await expect(page).toHaveURL('/esqueci-a-senha')
    await expect(
      page.getByText(
        'Se existe uma conta com ana@exemplo.com, o código chega em poucos minutos. Ele vale por 15 minutos.',
      ),
    ).toBeVisible()
    await expect(page.getByText('Está na mensagem "Código para trocar sua senha". Não feche esta página.')).toBeVisible()
    expect(bodiesTo('/api/v1/password-reset/requests')).toEqual([{ email: 'ana@exemplo.com' }])
    for (const { url } of api.receivedPasswordResets) expect(url).not.toMatch(/ana|exemplo/)
  })

  test('E01-REQ-41: an e-mail without an account sees the same screen', async ({ page }) => {
    await askCode(page, 'ninguem@exemplo.com')
    await expect(
      page.getByText(
        'Se existe uma conta com ninguem@exemplo.com, o código chega em poucos minutos. Ele vale por 15 minutos.',
      ),
    ).toBeVisible()
  })

  test('"Já tenho um código" opens the code screen without asking the API', async ({ page }) => {
    await openFromSignIn(page)
    await page.getByRole('button', { name: 'Já tenho um código' }).click()
    await expect(title(page)).toHaveText('Digite o código')
    await expect(title(page)).toBeFocused()
    expect(api.receivedPasswordResets).toEqual([])
  })

  test('an empty or incomplete e-mail is refused without asking the API', async ({ page }) => {
    await page.goto('/esqueci-a-senha')
    await expect(emailField(page)).toHaveValue('')
    await sendCodeButton(page).click()
    await expect(emailField(page)).toBeFocused()
    await expect(emailField(page)).toHaveAttribute('aria-invalid', 'true')
    await emailField(page).fill('ana@')
    await page.getByRole('button', { name: 'Já tenho um código' }).click()
    await expect(emailField(page)).toBeFocused()
    expect(api.receivedPasswordResets).toEqual([])
  })

  test('the code field opens the number keyboard and accepts the code from the message', async ({ page }) => {
    await askCode(page)
    await expect(codeField(page)).toHaveAttribute('inputmode', 'numeric')
    await expect(codeField(page)).toHaveAttribute('autocomplete', 'one-time-code')
  })

  for (const [typed, message] of [
    ['', 'Escreva o código que chegou por e-mail.'],
    ['4829', 'O código tem 6 números. Faltam 2.'],
    ['482 91', 'O código tem 6 números. Falta 1.'],
    ['4829131', 'O código tem só 6 números. Confira o que você escreveu.'],
  ] as const) {
    test(`"${typed}" says "${message}" without asking the API`, async ({ page }) => {
      await askCode(page)
      await codeField(page).fill(typed)
      await continueButton(page).click()
      await expect(codeField(page)).toBeFocused()
      await expect(codeField(page)).toHaveAccessibleDescription(new RegExp(message.replace(/\./g, '\\.')))
      await expect(page.getByText(message, { exact: true })).toBeVisible()
      expect(bodiesTo('/api/v1/password-reset/code')).toEqual([])
    })
  }

  test('a pasted "482 913" or "482-913" goes as 482913', async ({ page }) => {
    await askCode(page)
    await codeField(page).fill('482-913')
    await page.keyboard.press('Enter')
    await expect(title(page)).toHaveText('Crie outra senha')
    expect(bodiesTo('/api/v1/password-reset/code')).toEqual([{ email: 'ana@exemplo.com', code: CODE }])
  })
})

test.describe('E01-REQ-37 and E01-REQ-38: the code', () => {
  test('a wrong code keeps what was typed and puts the focus back on the field', async ({ page }) => {
    await askCode(page)
    await codeField(page).fill('111111')
    await continueButton(page).click()
    await expect(page.getByText('Código inválido.', { exact: true })).toBeVisible()
    await expect(codeField(page)).toBeFocused()
    await expect(codeField(page)).toHaveValue('111111')
    await expect(page.getByRole('main')).not.toContainText(/tentar mais|vezes/)
  })

  test('a code that is no longer valid takes the focus to the message', async ({ page }) => {
    api.addResetCode('ana@exemplo.com', '777777', 'gone')
    await askCode(page)
    await codeField(page).fill('777777')
    await continueButton(page).click()
    await expect(page.getByText(GONE_TEXT)).toBeFocused()
  })

  test('the button ignores the touch while the code is checked, with no waiting text', async ({ page }) => {
    const release = api.holdResetCodeChecks()
    await askCode(page)
    await codeField(page).fill(CODE)
    await continueButton(page).click()
    await expect(continueButton(page)).toHaveAttribute('aria-disabled', 'true')
    // O Playwright esperaria o fim do aria-disabled; a pessoa toca de novo na hora.
    await continueButton(page).click({ force: true })
    await expect(page.getByRole('main')).not.toContainText(/Conferindo|Enviando/)
    release()
    await expect(title(page)).toHaveText('Crie outra senha')
    expect(bodiesTo('/api/v1/password-reset/code')).toHaveLength(1)
  })

  test('"A mensagem não chegou?" is always there, and "Enviar outro código" says it in a status', async ({
    page,
  }) => {
    await askCode(page)
    await expect(page.getByText('A mensagem não chegou? Olhe a caixa de spam.', { exact: false })).toBeVisible()
    await anotherCodeButton(page).click()
    await expect(page.getByRole('status')).toHaveText('Código novo enviado. Só o mais novo vale.')
    await expect(anotherCodeButton(page)).toBeFocused()
    expect(bodiesTo('/api/v1/password-reset/requests')).toHaveLength(2)
  })

  test('"Usar outro e-mail" goes back with the e-mail written', async ({ page }) => {
    await askCode(page)
    await page.getByRole('button', { name: 'Usar outro e-mail' }).click()
    await expect(title(page)).toHaveText('Esqueci a senha')
    await expect(title(page)).toBeFocused()
    await expect(emailField(page)).toHaveValue('ana@exemplo.com')
  })

  test('without internet or with the API down, the code stays and the screen says why', async ({ page }) => {
    await askCode(page)
    await codeField(page).fill(CODE)
    await api.setOffline(true)
    await continueButton(page).click()
    await expect(page.getByRole('alert').filter({ hasText: OFFLINE })).toBeVisible()
    await api.setOffline(false)
    api.goDown()
    await continueButton(page).click()
    await expect(page.getByRole('alert').filter({ hasText: SERVER })).toBeVisible()
    await expect(codeField(page)).toHaveValue(CODE)
    api.comeBack()
    await continueButton(page).click()
    await expect(title(page)).toHaveText('Crie outra senha')
  })
})

test.describe('E01-REQ-37 and E01-REQ-43: the new password', () => {
  test('the right code opens "Crie outra senha", with the rules of the sign-up', async ({ page }) => {
    await typeRightCode(page)
    await expect(title(page)).toBeFocused()
    await expect(page.getByText('O código está certo. Agora escolha a senha nova.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Mostrar a senha' })).toBeVisible()
    await expect(page.locator('#regras-da-senha')).toBeVisible()
  })

  test('a password out of the rule does not ask for another code', async ({ page }) => {
    await typeRightCode(page)
    await fillNewPassword(page, 'curta')
    await changeButton(page).click()
    await expect(newPasswordField(page)).toBeFocused()
    expect(bodiesTo('/api/v1/password-reset/password')).toEqual([])

    api.refuseNextPassword([{ field: 'password', code: 'REPEATED_CHARACTER' }])
    await fillNewPassword(page)
    await changeButton(page).click()
    await expect(newPasswordField(page)).toBeFocused()
    await expect(newPasswordField(page)).toHaveAttribute('aria-invalid', 'true')

    await changeButton(page).click()
    await expect(title(page)).toHaveText('Senha trocada')
    expect(bodiesTo('/api/v1/password-reset/password')).toEqual([{ password: NEW_PASSWORD }, { password: NEW_PASSWORD }])
  })

  test('"Trocando sua senha…" while the API answers, then "Senha trocada"', async ({ page }) => {
    const release = api.holdPasswordChanges()
    await typeRightCode(page)
    await fillNewPassword(page)
    await changeButton(page).click()
    await expect(page.getByText('Trocando sua senha…')).toBeVisible()
    release()
    await expect(title(page)).toHaveText('Senha trocada')
    await expect(title(page)).toBeFocused()
    await expect(page).toHaveTitle('Senha trocada | Jandaira')
    await expect(
      page.getByText('Entre com a senha nova. Por segurança, sua conta foi fechada em todos os aparelhos.'),
    ).toBeVisible()
  })

  test('"Entrar" opens with the e-mail written and the password empty', async ({ page }) => {
    await typeRightCode(page)
    await fillNewPassword(page)
    await changeButton(page).click()
    await page.getByRole('button', { name: 'Entrar' }).click()
    await expect(page).toHaveURL('/entrar')
    await expect(emailField(page)).toHaveValue('ana@exemplo.com')
    await expect(page.getByLabel('Sua senha')).toHaveValue('')
  })

  test('15 minutes after the code, the screen asks for another one', async ({ page }) => {
    await typeRightCode(page)
    api.expireResetPermission()
    await fillNewPassword(page)
    await changeButton(page).click()
    const message = page.getByText('Passaram 15 minutos desde que você usou o código. Peça outro para trocar a senha.')
    await expect(message).toBeFocused()
    await anotherCodeButton(page).click()
    await expect(title(page)).toHaveText('Digite o código')
    await expect(page.getByRole('status')).toHaveText('Código novo enviado. Só o mais novo vale.')
  })

  test('the account open in this browser is closed by the change', async ({ page }) => {
    api.openAccount('Ana Souza')
    await page.goto('/esqueci-a-senha')
    await emailField(page).fill('ana@exemplo.com')
    await sendCodeButton(page).click()
    await codeField(page).fill(CODE)
    await continueButton(page).click()
    await fillNewPassword(page)
    await changeButton(page).click()
    await expect(title(page)).toHaveText('Senha trocada')
    await expect(page.getByRole('banner').getByRole('link', { name: 'Entrar' })).toBeVisible()
  })
})

test.describe('AD-27: the e-mail and the code stay in the page', () => {
  test('never in the address, the history nor the device', async ({ page }) => {
    await typeRightCode(page)
    const kept = await page.evaluate(() =>
      JSON.stringify([location.href, history.state, { ...localStorage }, { ...sessionStorage }, document.cookie]),
    )
    expect(kept).not.toMatch(/ana@|ana%40|482913/)
  })

  test('reloading goes back to the beginning, with the field empty', async ({ page }) => {
    await askCode(page)
    await page.reload()
    await expect(title(page)).toHaveText('Esqueci a senha')
    await expect(emailField(page)).toHaveValue('')
  })

  test('every sending carries the CSRF protection', async ({ page }) => {
    await typeRightCode(page)
    for (const headers of api.receivedHeaders) expect(headers['x-jandaira-request']).toBeTruthy()
  })
})
