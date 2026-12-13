import { randomUUID } from 'node:crypto'
import { expect, type Page, test } from '@playwright/test'

// ".invalid" nunca é um endereço de verdade. O README ensina a apagar estas contas.
const newEmail = () => `jornada-${randomUUID()}@jandaira.invalid`
const PASSWORD = 'Bola#73fim'

async function signUp(page: Page, name: string, email: string) {
  await page.goto('/')
  await page.getByRole('banner').getByRole('link', { name: 'Criar conta' }).click()
  await page.getByLabel('Seu nome').fill(name)
  await page.getByLabel('Seu e-mail').fill(email)
  await page.getByLabel('Crie uma senha').fill(PASSWORD)
  await page.getByLabel('Escreva a senha de novo').fill(PASSWORD)
  await page.getByRole('button', { name: 'Criar conta' }).click()
}

test('Ana creates the account and sees "Minhas aulas" with her name', async ({ page, context }) => {
  const consoleErrors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })

  await signUp(page, 'Ana Souza', newEmail())
  await expect(page).toHaveURL('/minhas-aulas')
  await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()

  await page.reload()
  await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()

  const cookies = await context.cookies()
  expect(cookies).toHaveLength(1)
  expect(cookies[0]).toMatchObject({
    name: '__Host-jandaira-session',
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
    path: '/',
    expires: -1,
  })
  const readableByTheSite = await page.evaluate(() =>
    JSON.stringify([document.cookie, { ...localStorage }, { ...sessionStorage }]),
  )
  expect(readableByTheSite).not.toContain(cookies[0]?.value)
  expect(consoleErrors.filter((text) => /content security policy/i.test(text))).toEqual([])
})

test('the same e-mail does not create another account', async ({ page, browser }) => {
  const email = newEmail()
  await signUp(page, 'Ana Souza', email)
  await expect(page).toHaveURL('/minhas-aulas')

  const anotherBrowser = await browser.newContext()
  const anotherPage = await anotherBrowser.newPage()
  await signUp(anotherPage, 'Outra Ana', email.toUpperCase())
  await expect(anotherPage.getByText('Já existe uma conta com este e-mail.')).toBeVisible()
  expect(await anotherBrowser.cookies()).toEqual([])
  await anotherBrowser.close()
})

test('without an open account, "Minhas aulas" leads to the home page', async ({ page }) => {
  await page.goto('/minhas-aulas')
  await expect(page).toHaveURL('/')
  expect(await page.evaluate(async () => (await fetch('/api/v1/session')).status)).toBe(204)
})

test('the API refuses a sending without the CSRF protection', async ({ page }) => {
  await page.goto('/')
  const status = await page.evaluate(async () => {
    const response = await fetch('/api/v1/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    })
    return response.status
  })
  expect(status).toBe(403)
})
