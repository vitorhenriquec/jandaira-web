import { randomUUID } from 'node:crypto'
import { expect, type Page, test } from '@playwright/test'
import { newEmail, signIn, signUp } from '../support/realAccount'

/**
 * A conta que ganhou o papel pelo comando de jandaira-back, em ./scripts/preparar-administrador.sh. O comando roda
 * fora daqui: o container da jornada não controla o Docker da máquina.
 */
const ADMINISTRATOR = process.env.JANDAIRA_ADMINISTRADOR ?? ''
const usersLink = (page: Page) => page.getByRole('main').getByRole('link', { name: 'Usuários' })

const header = (page: Page) => page.getByRole('banner')
const title = (page: Page) => page.getByRole('heading', { level: 1 })
const administrationLink = (page: Page) =>
  header(page).getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Administração' })

test.beforeAll(() => {
  expect(ADMINISTRATOR, 'Passe em JANDAIRA_ADMINISTRADOR o e-mail de ./scripts/preparar-administrador.sh').toMatch(
    /^jornada-.+@jandaira\.invalid$/,
  )
})

test('Vitor, made administrator by the command, signs in to "Administração"', async ({ page }) => {
  await page.goto('/entrar')
  await signIn(page, ADMINISTRATOR)

  await expect(page).toHaveURL('/administracao')
  await expect(title(page)).toHaveText('Administração')
  await expect(usersLink(page)).toBeVisible()
  await expect(administrationLink(page)).toHaveAttribute('aria-current', 'page')
  await expect(header(page).getByRole('link', { name: 'Minhas aulas' })).toHaveCount(0)

  await page.goto('/minhas-aulas')
  await expect(page).toHaveURL('/administracao')
})

test('without a session, "Administração" leads to "Entrar" and back', async ({ page }) => {
  await page.goto('/administracao')
  await expect(page.getByText('Entre de novo para continuar.')).toBeVisible()

  await signIn(page, ADMINISTRATOR)

  await expect(page).toHaveURL('/administracao')
  await expect(usersLink(page)).toBeVisible()
})

test('Vitor finds, without the accent, an account created just now', async ({ page, browser }) => {
  // Um sobrenome só desta vez: o banco pode ter outras contas de jornadas anteriores.
  const surname = randomUUID().slice(0, 8)
  const email = newEmail()
  const other = await browser.newPage()
  await signUp(other, `Élisa ${surname}`, email)
  await expect(other.getByText(`Você entrou como Élisa ${surname}.`)).toBeVisible()
  await other.close()

  await page.goto('/entrar')
  await signIn(page, ADMINISTRATOR)
  await usersLink(page).click()
  await page.getByLabel('Procurar pelo nome ou e-mail').fill(`elisa ${surname}`)

  await expect(page.getByRole('main').getByRole('status')).toHaveText('1 conta')
  const found = page.locator('.list > li')
  await expect(found).toContainText(`Élisa ${surname}`)
  await expect(found).toContainText(email)
  await expect(found).toContainText('Ainda não confirmou o e-mail, então não pode ter papel.')
})

test('Ana, without the role, finds no "Administração"', async ({ page }) => {
  await signUp(page, 'Ana Souza', newEmail())
  await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()
  await expect(header(page).getByRole('link', { name: 'Minhas aulas' })).toBeVisible()

  await page.goto('/administracao')

  await expect(page).toHaveTitle('Página não encontrada | Jandaira')
  await expect(page).toHaveURL('/administracao')

  await page.goto('/administracao/usuarios')
  await expect(page).toHaveTitle('Página não encontrada | Jandaira')
})
