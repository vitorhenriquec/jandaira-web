import { expect, type Page, test } from '@playwright/test'
import { newEmail, PASSWORD, readResetCode, signIn, signUp } from '../support/realAccount'

const NEW_PASSWORD = 'Nuvem#82kt'
const ONE_MINUTE_IN_MS = 60_000
const RESET_COOKIE = '__Host-jandaira-password-reset'

const title = (page: Page) => page.getByRole('heading', { level: 1 })
const codeField = (page: Page) => page.getByLabel('Código', { exact: true })
const continueButton = (page: Page) => page.getByRole('button', { name: 'Continuar' })
const toConfirm = (page: Page) => page.getByRole('heading', { name: 'Conta criada. Falta confirmar o e-mail.' })

async function typeCode(page: Page, code: string) {
  await codeField(page).fill(code)
  await continueButton(page).click()
}

/**
 * Verify da história 1.24: Ana está dentro no celular e troca a senha no computador. A conta nunca confirmou o e-mail,
 * e o código que chega por e-mail confirma também o e-mail (AD-31).
 */
test('Ana forgets the password on the computer, and the phone asks for the new one', async ({ page, browser }) => {
  // O limite é de 1 pedido por minuto, e a API real não tem relógio de teste.
  test.setTimeout(180_000)
  const phone = page
  const email = newEmail()
  await signUp(phone, 'Ana Souza', email)
  await expect(phone.getByText('Você entrou como Ana Souza.')).toBeVisible()
  await expect(toConfirm(phone)).toBeVisible()

  const computerContext = await browser.newContext()
  const computer = await computerContext.newPage()
  await computer.goto('/entrar')
  await expect(computer.getByRole('banner').getByRole('link', { name: 'Criar conta' })).toBeVisible()
  await computer.getByLabel('Seu e-mail').fill(email)
  await computer.getByRole('link', { name: 'Esqueci a senha' }).click()
  await expect(title(computer)).toHaveText('Esqueci a senha')
  await expect(computer.getByLabel('Seu e-mail')).toHaveValue(email)

  await computer.getByRole('button', { name: 'Enviar o código' }).click()
  await expect(title(computer)).toHaveText('Digite o código')
  await expect(computer.getByText(`Se existe uma conta com ${email}, o código chega`)).toBeVisible()
  const firstCode = await readResetCode(computer, email)

  // Ela fecha a página para ver o e-mail e volta por "Já tenho um código": nenhuma mensagem nova.
  await computer.goto('/entrar')
  await computer.getByLabel('Seu e-mail').fill(email)
  await computer.getByRole('link', { name: 'Esqueci a senha' }).click()
  await computer.getByRole('button', { name: 'Já tenho um código' }).click()
  await expect(title(computer)).toHaveText('Digite o código')

  // "Enviar outro código", 1 minuto depois: só o mais novo vale.
  await computer.waitForTimeout(ONE_MINUTE_IN_MS)
  await computer.getByRole('button', { name: 'Enviar outro código' }).click()
  await expect(computer.getByRole('status')).toHaveText('Código novo enviado. Só o mais novo vale.')
  const code = await readResetCode(computer, email, 2)
  if (firstCode !== code) {
    await typeCode(computer, firstCode)
    await expect(computer.getByText('Toque em "Enviar outro código"', { exact: false })).toBeFocused()
  }

  await typeCode(computer, code)
  await expect(title(computer)).toHaveText('Crie outra senha')
  await expect(computer.getByText('O código está certo. Agora escolha a senha nova.')).toBeVisible()
  expect(await computerContext.cookies()).toMatchObject([
    { name: RESET_COOKIE, httpOnly: true, secure: true, sameSite: 'Strict', path: '/' },
  ])

  // Uma senha fora da regra não pede outro código.
  await computer.getByLabel('Crie uma senha').fill('bola')
  await computer.getByLabel('Escreva a senha de novo').fill('bola')
  await computer.getByRole('button', { name: 'Trocar a senha' }).click()
  await expect(computer.getByLabel('Crie uma senha')).toBeFocused()
  await computer.getByLabel('Crie uma senha').fill(NEW_PASSWORD)
  await computer.getByLabel('Escreva a senha de novo').fill(NEW_PASSWORD)
  await computer.getByRole('button', { name: 'Trocar a senha' }).click()

  await expect(title(computer)).toHaveText('Senha trocada')
  expect(await computerContext.cookies()).toEqual([])

  // O celular cai em "Entrar" no pedido seguinte.
  await phone.goto('/minhas-aulas')
  await expect(phone).toHaveURL('/entrar?voltar=%2Fminhas-aulas')

  await computer.getByRole('button', { name: 'Entrar' }).click()
  await expect(computer.getByLabel('Seu e-mail')).toHaveValue(email)
  await signIn(computer, email, PASSWORD)
  await expect(computer.getByText('O e-mail ou a senha não confere.')).toBeFocused()
  await signIn(computer, email, NEW_PASSWORD)
  await expect(computer.getByText('Você entrou como Ana Souza.')).toBeVisible()
  await expect(toConfirm(computer)).toHaveCount(0)

  // O mesmo código, digitado de novo, não vale mais.
  const another = await browser.newContext()
  const stranger = await another.newPage()
  await stranger.goto('/esqueci-a-senha')
  await stranger.getByLabel('Seu e-mail').fill(email)
  await stranger.getByRole('button', { name: 'Já tenho um código' }).click()
  await typeCode(stranger, code)
  await expect(stranger.getByText('Código inválido.', { exact: true })).toBeVisible()
  await expect(stranger.getByText('Toque em "Enviar outro código"', { exact: false })).toBeFocused()
  await another.close()
  await computerContext.close()
})

/** Pede o código e erra 5 vezes: a tela conta as tentativas e, no quinto erro, oferece outro código. */
async function askCodeAndFailFiveTimes(page: Page, email: string) {
  await page.goto('/esqueci-a-senha')
  await page.getByLabel('Seu e-mail').fill(email)
  await page.getByRole('button', { name: 'Enviar o código' }).click()
  await expect(title(page)).toHaveText('Digite o código')
  // Tem 6 caracteres e não é número: nunca é o código sorteado.
  await codeField(page).fill('abcdef')
  for (const left of ['4 vezes', '3 vezes', '2 vezes', '1 vez']) {
    await continueButton(page).click()
    await expect(page.getByText(`Código inválido. Você pode tentar mais ${left}.`, { exact: true })).toBeVisible()
    await expect(codeField(page)).toBeFocused()
  }
  await continueButton(page).click()
  await expect(page.getByText('Toque em "Enviar outro código"', { exact: false })).toBeFocused()
}

/** Verify da história 1.25: Ana erra 5 vezes, espera e troca a senha com o código novo. Sem conta, a tela diz o mesmo. */
test('Ana fails the code 5 times, waits a minute and changes the password with the new code', async ({ page }) => {
  test.setTimeout(180_000)
  const email = newEmail()
  await signUp(page, 'Ana Souza', email)
  await expect(toConfirm(page)).toBeVisible()
  const anotherCode = page.getByRole('button', { name: 'Enviar outro código' })
  const wait = page.getByRole('alert').filter({ hasText: 'Espere 1 minuto para pedir outro código.' })

  await askCodeAndFailFiveTimes(page, email)
  const endedCode = await readResetCode(page, email)
  await typeCode(page, endedCode)
  await expect(page.getByText('Toque em "Enviar outro código"', { exact: false })).toBeFocused()

  await page.waitForTimeout(ONE_MINUTE_IN_MS)
  await anotherCode.click()
  // Com a conta aberta, o cabeçalho também tem uma área de estado.
  await expect(page.getByRole('main').getByRole('status')).toHaveText('Código novo enviado. Só o mais novo vale.')
  await anotherCode.click()
  await expect(wait).toBeVisible()
  await expect(anotherCode).toBeFocused()

  await typeCode(page, await readResetCode(page, email, 2))
  await expect(title(page)).toHaveText('Crie outra senha')
  await page.getByLabel('Crie uma senha').fill(NEW_PASSWORD)
  await page.getByLabel('Escreva a senha de novo').fill(NEW_PASSWORD)
  await page.getByRole('button', { name: 'Trocar a senha' }).click()
  await expect(title(page)).toHaveText('Senha trocada')

  await askCodeAndFailFiveTimes(page, newEmail())
  await anotherCode.click()
  await expect(wait).toBeVisible()
})
