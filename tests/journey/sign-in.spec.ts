import { type BrowserContext, expect, type Page, test } from '@playwright/test'
import { newEmail, PASSWORD, readSessionCode, signIn, signUp } from '../support/realAccount'

const header = (page: Page) => page.getByRole('banner')
const welcome = (page: Page, name: string) => page.getByText(`Você entrou como ${name}.`)
const signedOutTitle = (page: Page) => page.getByRole('heading', { level: 1, name: 'Você saiu da Jandaira' })

async function signOut(page: Page) {
  await header(page).getByRole('button', { name: 'Sair' }).click()
  await expect(signedOutTitle(page)).toBeVisible()
}

/** Cria a conta e sai dela, para a pessoa ter para onde entrar. */
async function leaveAccountReady(page: Page, name: string): Promise<string> {
  const email = newEmail()
  await signUp(page, name, email)
  await expect(welcome(page, name)).toBeVisible()
  await signOut(page)
  return email
}

async function openSignIn(context: BrowserContext): Promise<Page> {
  const tab = await context.newPage()
  await tab.goto('/entrar')
  await expect(header(tab).getByRole('link', { name: 'Criar conta' })).toBeVisible()
  return tab
}

/** Troca o código da sessão no navegador e conta o que a API responde a quem o usa. */
async function askWithCode(page: Page, code: string): Promise<number> {
  const context = page.context()
  const [cookie] = await context.cookies()
  if (!cookie) throw new Error('A conta precisa estar aberta')
  await context.addCookies([{ ...cookie, value: code }])
  return page.evaluate(async () => (await fetch('/api/v1/session')).status)
}

test('Ana creates the account, signs out and signs in again', async ({ page, context }) => {
  const email = await leaveAccountReady(page, 'Ana Souza')
  await page.getByRole('main').getByRole('link', { name: 'Entrar' }).click()
  await signIn(page, email, 'Bola#73fin')
  await expect(page.getByText('O e-mail ou a senha não confere.')).toBeFocused()
  expect(await context.cookies()).toEqual([])

  await signIn(page, `${email.toUpperCase()} `)
  await expect(page).toHaveURL('/minhas-aulas')
  await expect(welcome(page, 'Ana Souza')).toBeVisible()
  expect(await context.cookies()).toMatchObject([
    { name: '__Host-jandaira-session', httpOnly: true, secure: true, sameSite: 'Lax', path: '/', expires: -1 },
  ])
  await page.reload()
  await expect(welcome(page, 'Ana Souza')).toBeVisible()
})

test('Ana gets the password wrong 5 times and reads how long to wait, and Bia signs in', async ({ page, context }) => {
  const biaEmail = await leaveAccountReady(page, 'Bia Lima')
  const anaEmail = await leaveAccountReady(page, 'Ana Souza')
  await page.goto('/entrar')
  for (let attempt = 0; attempt < 5; attempt++) {
    await signIn(page, anaEmail, 'Bola#73fin')
    await expect(page.getByText('O e-mail ou a senha não confere.')).toBeFocused()
  }

  // Nem a senha certa entra. A espera começou há poucos segundos: para cima, ainda são 15 minutos.
  await signIn(page, anaEmail)
  await expect(page.getByText('Foram muitas tentativas. Espere 15 minutos e tente de novo.')).toBeFocused()
  await expect(page.getByLabel('Seu e-mail')).toHaveValue(anaEmail)
  expect(await context.cookies()).toEqual([])

  await signIn(page, biaEmail)
  await expect(welcome(page, 'Bia Lima')).toBeVisible()
})

test('Ana goes back to the page she asked for', async ({ page }) => {
  const email = await leaveAccountReady(page, 'Ana Souza')
  await page.goto('/minhas-aulas?x=1')
  await expect(page.getByText('Entre de novo para continuar.')).toBeVisible()
  await signIn(page, email)
  await expect(page).toHaveURL('/minhas-aulas?x=1')
  await expect(welcome(page, 'Ana Souza')).toBeVisible()
})

test('the e-mail that already has an account leads to "Entrar"', async ({ page }) => {
  const email = await leaveAccountReady(page, 'Ana Souza')
  await signUp(page, 'Ana Souza', email)
  await page.getByRole('button', { name: 'Entrar com este e-mail' }).click()
  await expect(page.getByLabel('Seu e-mail')).toHaveValue(email)
  await page.getByLabel('Sua senha').fill(PASSWORD)
  await page.getByLabel('Sua senha').press('Enter')
  await expect(welcome(page, 'Ana Souza')).toBeVisible()
})

for (const way of ['signs in', 'creates an account']) {
  test(`Bia ${way} in another tab, and the account of Ana closes in this browser`, async ({ page, context }) => {
    const biaEmail = await leaveAccountReady(page, 'Bia Lima')
    const biaTab = await openSignIn(context)
    if (way === 'creates an account') await header(biaTab).getByRole('link', { name: 'Criar conta' }).click()
    await signUp(page, 'Ana Souza', newEmail())
    await expect(welcome(page, 'Ana Souza')).toBeVisible()
    const anaCode = await readSessionCode(context)

    if (way === 'signs in') await signIn(biaTab, biaEmail)
    else await fillSignUp(biaTab)

    await expect(welcome(biaTab, 'Bia Lima')).toBeVisible()
    await expect(signedOutTitle(page)).toBeVisible()
    await expect(page).toHaveURL('/voce-saiu')
    await expect(biaTab.locator('body')).not.toContainText('Ana')
    const biaCode = await readSessionCode(context)
    expect(biaCode).not.toBe(anaCode)
    expect(await askWithCode(page, anaCode)).toBe(204)
    expect(await askWithCode(page, biaCode)).toBe(200)
  })
}

test('the same account stays open in two browsers', async ({ page, context, browser }) => {
  const email = await leaveAccountReady(page, 'Ana Souza')
  const anotherBrowser = await browser.newContext()
  const anotherPage = await openSignIn(anotherBrowser)
  await signIn(anotherPage, email)
  await expect(welcome(anotherPage, 'Ana Souza')).toBeVisible()
  await page.goto('/entrar')
  await signIn(page, email)
  await expect(welcome(page, 'Ana Souza')).toBeVisible()

  expect(await readSessionCode(context)).not.toBe(await readSessionCode(anotherBrowser))
  await anotherPage.reload()
  await expect(welcome(anotherPage, 'Ana Souza')).toBeVisible()
  await anotherBrowser.close()
})

/** Preenche o cadastro na aba que já estava aberta, sem recarregá-la. */
async function fillSignUp(page: Page) {
  await page.getByLabel('Seu nome').fill('Bia Lima')
  await page.getByLabel('Seu e-mail').fill(newEmail())
  await page.getByLabel('Crie uma senha').fill(PASSWORD)
  await page.getByLabel('Escreva a senha de novo').fill(PASSWORD)
  await page.getByRole('button', { name: 'Criar conta' }).click()
}
