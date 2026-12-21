import { expect, type Locator, type Page, test } from '@playwright/test'
import { SimulatedApi } from './support/simulatedApi'

const PASSWORD = 'Bola#73fim'
const NEW_PASSWORD = 'Nuvem#82kt'
const CODE = '482913'
const GONE_TEXT = 'Código inválido. Toque em "Enviar outro código" e use o número da mensagem mais nova.'
const WAIT_A_MINUTE = 'Espere 1 minuto para pedir outro código. O primeiro pode estar a caminho.'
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

/** Escreve o código e toca em "Continuar". */
async function sendCode(page: Page, code: string) {
  await codeField(page).fill(code)
  await continueButton(page).click()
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
    await expect(page.getByText('Código inválido. Você pode tentar mais 4 vezes.', { exact: true })).toBeVisible()
    await expect(codeField(page)).toBeFocused()
    await expect(codeField(page)).toHaveValue('111111')
    await expect(codeField(page)).toHaveAttribute('aria-invalid', 'true')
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

  test('the two buttons of the notice fill its width together, and every message comes after them', async ({ page }) => {
    const boxOf = async (target: Locator) => {
      const box = await target.boundingBox()
      if (!box) throw new Error('O aviso e os botões precisam estar na tela')
      // Na página, e não na janela: um toque pode rolar a tela.
      const y = box.y + (await page.evaluate(() => window.scrollY))
      return { x: box.x, y, right: box.x + box.width, bottom: y + box.height }
    }
    const otherEmailButton = page.getByRole('button', { name: 'Usar outro e-mail' })
    const readTops = async () => [
      Math.round((await boxOf(anotherCodeButton(page))).y),
      Math.round((await boxOf(otherEmailButton)).y),
    ]
    await askCode(page)
    const text = await boxOf(page.locator('.notice > p').first())
    const another = await boxOf(anotherCodeButton(page))
    const otherEmail = await boxOf(otherEmailButton)
    const tops = await readTops()
    expect(another.x).toBeCloseTo(text.x, 0)
    expect(otherEmail.right).toBeCloseTo(text.right, 0)
    const gap = otherEmail.y > another.y ? otherEmail.y - another.bottom : otherEmail.x - another.right
    expect(gap).toBeCloseTo(8, 0)

    await anotherCodeButton(page).click()
    const sent = page.getByRole('status').filter({ hasText: 'Código novo enviado. Só o mais novo vale.' })
    expect((await boxOf(sent)).y).toBeGreaterThanOrEqual(otherEmail.bottom)
    expect(await readTops()).toEqual(tops)

    api.limitResetCodeRequests('MINUTE', 40)
    await anotherCodeButton(page).click()
    expect((await boxOf(page.getByText(WAIT_A_MINUTE))).y).toBeGreaterThanOrEqual(otherEmail.bottom)
    expect(await readTops()).toEqual(tops)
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

test.describe('E01-REQ-40: five wrong codes', () => {
  for (const email of ['ana@exemplo.com', 'ninguem@exemplo.com']) {
    test(`the same wrong code sent 5 times without typing counts down and then takes the focus to the message (${email})`, async ({
      page,
    }) => {
      await askCode(page, email)
      await codeField(page).fill('111111')
      for (const left of ['4 vezes', '3 vezes', '2 vezes', '1 vez']) {
        await continueButton(page).click()
        const message = `Código inválido. Você pode tentar mais ${left}.`
        await expect(page.getByText(message, { exact: true })).toHaveCount(1)
        await expect(codeField(page)).toBeFocused()
        await expect(codeField(page)).toHaveAccessibleDescription(new RegExp(message.replace(/\./g, '\\.')))
      }

      await continueButton(page).click()

      await expect(page.getByText(GONE_TEXT)).toBeFocused()
      await expect(page.getByRole('main')).not.toContainText('tentar mais')
      await expect(codeField(page)).not.toHaveAttribute('aria-invalid', 'true')
      await expect(codeField(page)).toHaveValue('111111')
      await expect(anotherCodeButton(page)).toBeVisible()
      expect(bodiesTo('/api/v1/password-reset/code')).toHaveLength(5)
    })
  }

  test('the right code after the fifth error is refused, and another code starts the count again', async ({ page }) => {
    await askCode(page)
    for (let time = 0; time < 5; time++) {
      await sendCode(page, '111111')
      await expect.poll(() => bodiesTo('/api/v1/password-reset/code').length).toBe(time + 1)
      await expect(continueButton(page)).not.toHaveAttribute('aria-disabled', 'true')
    }
    await sendCode(page, CODE)
    await expect(page.getByText(GONE_TEXT)).toBeFocused()

    await anotherCodeButton(page).click()
    await expect(page.getByRole('status')).toHaveText('Código novo enviado. Só o mais novo vale.')
    await expect(page.getByText(GONE_TEXT)).toHaveCount(0)
    api.addResetCode('ana@exemplo.com', '555555')
    await sendCode(page, '111111')
    await expect(page.getByText('Código inválido. Você pode tentar mais 4 vezes.', { exact: true })).toBeVisible()
    await sendCode(page, '555555')
    await expect(title(page)).toHaveText('Crie outra senha')
  })

  test('an empty, incomplete or long code spends no attempt', async ({ page }) => {
    await askCode(page)
    for (const typed of ['', '4829', '4829131']) await sendCode(page, typed)
    await sendCode(page, '111111')
    await expect(page.getByText('Código inválido. Você pode tentar mais 4 vezes.', { exact: true })).toBeVisible()
    expect(bodiesTo('/api/v1/password-reset/code')).toHaveLength(1)
  })

  test('E01-REQ-41: "Já tenho um código" for an e-mail without any request has nothing to try', async ({ page }) => {
    await openFromSignIn(page, 'ninguem@exemplo.com')
    await page.getByRole('button', { name: 'Já tenho um código' }).click()
    await sendCode(page, CODE)
    await expect(page.getByText(GONE_TEXT)).toBeFocused()
    await expect(anotherCodeButton(page)).toBeVisible()
  })
})

test.describe('E01-REQ-42: too many requests', () => {
  /** O leitor de tela anuncia o aviso uma vez, e o foco fica no botão, que continua ativo. */
  async function expectWait(page: Page, button: Locator, message: string) {
    await expect(page.getByRole('alert').filter({ hasText: message })).toHaveCount(1)
    await expect(page.getByText(message, { exact: true })).toHaveCount(1)
    await expect(button).toBeFocused()
    await expect(button).toBeEnabled()
    await expect(page.getByRole('main')).not.toContainText('Código novo enviado')
  }

  const limits = [
    ['MINUTE', 40, WAIT_A_MINUTE],
    ['EMAIL', 41 * 60 + 10, 'Você já pediu muitos códigos. Espere 42 minutos e tente de novo.'],
    ['EMAIL', 4 * 3600 + 5 * 60, 'Você já pediu muitos códigos. Espere 5 horas e tente de novo.'],
    ['NETWORK', 3600, 'Muitos códigos foram pedidos nesta rede. Espere 60 minutos e tente de novo.'],
  ] as const

  for (const [limit, seconds, message] of limits) {
    test(`in "Esqueci a senha": "${message}"`, async ({ page }) => {
      api.limitResetCodeRequests(limit, seconds)
      await openFromSignIn(page)
      await sendCodeButton(page).focus()
      await page.keyboard.press('Enter')
      await expectWait(page, sendCodeButton(page), message)
      await expect(title(page)).toHaveText('Esqueci a senha')
      await expect(emailField(page)).toHaveValue('ana@exemplo.com')

      api.liftResetCodeLimit()
      await page.keyboard.press('Enter')
      await expect(title(page)).toHaveText('Digite o código')
    })

    test(`in "Digite o código": "${message}"`, async ({ page }) => {
      await askCode(page)
      await sendCode(page, '111111')
      const wrongCode = page.getByText('Código inválido. Você pode tentar mais 4 vezes.', { exact: true })
      await expect(wrongCode).toBeVisible()
      api.limitResetCodeRequests(limit, seconds)
      await anotherCodeButton(page).focus()
      await page.keyboard.press('Enter')
      await expectWait(page, anotherCodeButton(page), message)
      await expect(codeField(page)).toHaveValue('111111')
      await expect(wrongCode).toBeVisible()

      // O código atual ainda vale, com os mesmos erros.
      await sendCode(page, CODE)
      await expect(title(page)).toHaveText('Crie outra senha')
    })

    test(`in "Passaram 15 minutos…": "${message}"`, async ({ page }) => {
      await typeRightCode(page)
      api.expireResetPermission()
      await fillNewPassword(page)
      await changeButton(page).click()
      await expect(page.getByText('Passaram 15 minutos', { exact: false })).toBeFocused()
      api.limitResetCodeRequests(limit, seconds)
      await anotherCodeButton(page).focus()
      await page.keyboard.press('Enter')
      await expectWait(page, anotherCodeButton(page), message)

      api.liftResetCodeLimit()
      await page.keyboard.press('Enter')
      await expect(title(page)).toHaveText('Digite o código')
    })
  }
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
