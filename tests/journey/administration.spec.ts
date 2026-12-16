import { expect, type Page, test } from '@playwright/test'
import { newEmail, signIn, signUp } from '../support/realAccount'

/**
 * A conta que ganhou o papel pelo comando de jandaira-back, em ./scripts/preparar-administrador.sh. O comando roda
 * fora daqui: o container da jornada não controla o Docker da máquina.
 */
const ADMINISTRATOR = process.env.JANDAIRA_ADMINISTRADOR ?? ''
const EMPTY = 'As telas da Administração aparecem aqui à medida que ficam prontas.'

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
  await expect(page.getByRole('main')).toContainText(EMPTY)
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
  await expect(page.getByRole('main')).toContainText(EMPTY)
})

test('Ana, without the role, finds no "Administração"', async ({ page }) => {
  await signUp(page, 'Ana Souza', newEmail())
  await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()
  await expect(header(page).getByRole('link', { name: 'Minhas aulas' })).toBeVisible()

  await page.goto('/administracao')

  await expect(page).toHaveTitle('Página não encontrada | Jandaira')
  await expect(page).toHaveURL('/administracao')
})
