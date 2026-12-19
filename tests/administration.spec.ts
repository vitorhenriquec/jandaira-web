import { expect, type Page, test } from '@playwright/test'
import { SimulatedApi } from './support/simulatedApi'

const PASSWORD = 'Bola#73fim'
const USERS = 'Ache uma pessoa e dê ou retire o papel de Revisor ou de Administrador.'
const EMPTY = 'As telas da Administração aparecem aqui à medida que ficam prontas.'

const header = (page: Page) => page.getByRole('banner')
const title = (page: Page) => page.getByRole('heading', { level: 1 })
const mainNavigation = (page: Page) => header(page).getByRole('navigation', { name: 'Principal' })
const administrationLink = (page: Page) => mainNavigation(page).getByRole('link', { name: 'Administração' })

/** Só os campos usados: o Firefox não devolve o objeto inteiro do estilo. */
const underlineOf = (page: Page) =>
  administrationLink(page).evaluate((link) => {
    const { textDecorationLine, textDecorationThickness } = getComputedStyle(link)
    return { textDecorationLine, textDecorationThickness }
  })

// Com o service worker ativo, alguns pedidos não passariam pela API simulada.
test.use({ serviceWorkers: 'block' })

let api: SimulatedApi

test.beforeEach(async ({ context }) => {
  api = await SimulatedApi.start(context)
  api.registerAccount('vitor@exemplo.com', PASSWORD, 'Vitor', 'vitor', { administrator: true })
  api.registerAccount('ana@exemplo.com', PASSWORD, 'Ana Souza')
})

async function signIn(page: Page, email: string) {
  await page.getByLabel('Seu e-mail').fill(email)
  await page.getByLabel('Sua senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
}

async function expectAdministration(page: Page) {
  await expect(page).toHaveURL('/administracao')
  await expect(page).toHaveTitle('Administração | Jandaira')
  await expect(title(page)).toHaveText('Administração')
}

test.describe('E01-REQ-34: the administrator signs in to "Administração"', () => {
  test('signing in through the form opens "Administração", with its own header', async ({ page }) => {
    await page.goto('/entrar')
    await signIn(page, 'vitor@exemplo.com')

    await expectAdministration(page)
    await expect(header(page).getByRole('link', { name: 'Minhas aulas' })).toHaveCount(0)
    await expect(administrationLink(page)).toBeVisible()
    await expect(header(page).getByRole('button', { name: 'Sair', exact: true })).toBeVisible()
  })

  test('the page shows the destination "Usuários", with its sentence, and the header marks the current page', async ({ page }) => {
    api.openAccount('Vitor', 'vitor', { administrator: true })
    await page.goto('/administracao')

    await expectAdministration(page)
    const destination = page.getByRole('main').getByRole('listitem')
    await expect(destination).toHaveCount(1)
    await expect(destination).toContainText(USERS)
    await expect(destination.getByRole('link', { name: 'Usuários' })).toHaveAttribute('href', '/administracao/usuarios')
    await expect(page.getByRole('main')).not.toContainText(EMPTY)
    await expect(administrationLink(page)).toHaveAttribute('aria-current', 'page')
  })

  test('the current page is marked by a thicker underline, not only by colour', async ({ page }) => {
    api.openAccount('Vitor', 'vitor', { administrator: true })
    await page.goto('/administracao')
    await expect(administrationLink(page)).toHaveAttribute('aria-current', 'page')
    expect(await underlineOf(page)).toEqual({ textDecorationLine: 'underline', textDecorationThickness: '3px' })

    await page.goto('/')
    await expect(administrationLink(page)).not.toHaveAttribute('aria-current')
    expect(await underlineOf(page)).toEqual({ textDecorationLine: 'underline', textDecorationThickness: '1px' })
  })

  test('the link of the header leads to "Administração" and moves the focus to the title', async ({ page }) => {
    api.openAccount('Vitor', 'vitor', { administrator: true })
    await page.goto('/')
    await expect(administrationLink(page)).toBeVisible()

    await administrationLink(page).click()

    await expectAdministration(page)
    await expect(title(page)).toBeFocused()
  })

  test('"Minhas aulas" leads the administrator to "Administração", replacing the address', async ({ page }) => {
    api.openAccount('Vitor', 'vitor', { administrator: true })
    await page.goto('/')
    await page.goto('/minhas-aulas')

    await expectAdministration(page)
    await page.goBack()
    await expect(page).toHaveURL('/')
  })

  test('the role given while the account is open counts on the next page', async ({ page }) => {
    api.openAccount('Vitor', 'vitor')
    await page.goto('/minhas-aulas')
    await expect(page.getByText('Você entrou como Vitor.')).toBeVisible()

    api.grantAdministrator()
    await page.getByRole('link', { name: 'Jandaira' }).click()

    await expect(administrationLink(page)).toBeVisible()
    await expect(header(page).getByRole('link', { name: 'Minhas aulas' })).toHaveCount(0)
  })

  test('without a session, leads to "Entrar" and back to "Administração"', async ({ page }) => {
    await page.goto('/administracao')

    await expect(page).toHaveURL('/entrar?voltar=%2Fadministracao')
    await expect(page.getByText('Entre de novo para continuar.')).toBeVisible()
    await signIn(page, 'vitor@exemplo.com')

    await expectAdministration(page)
    await expect(page.getByRole('main')).toContainText(USERS)
  })

  test('with the API down, shows the title and says so', async ({ page }) => {
    api.goDown()
    await page.goto('/administracao')

    await expect(title(page)).toHaveText('Administração')
    await expect(page.getByRole('alert')).toHaveText(
      'Não conseguimos falar com a Jandaira. Tente de novo em alguns minutos.',
    )
    await expect(page.getByRole('main')).not.toContainText(USERS)
  })

  test('signing out leads to "Você saiu"', async ({ page }) => {
    api.openAccount('Vitor', 'vitor', { administrator: true })
    await page.goto('/administracao')
    await expect(page.getByRole('main')).toContainText(USERS)

    await header(page).getByRole('button', { name: 'Sair', exact: true }).click()

    await expect(page).toHaveURL('/voce-saiu')
    await expect(title(page)).toHaveText('Você saiu da Jandaira')
  })
})

test.describe('E01-REQ-34: "Administração" does not exist for other accounts', () => {
  test('an account without the role sees "not found", at the same address', async ({ page }) => {
    api.openAccount('Ana Souza')
    await page.goto('/administracao')

    await expect(page).toHaveTitle('Página não encontrada | Jandaira')
    await expect(page).toHaveURL('/administracao')
    await expect(page.getByRole('main')).not.toContainText(USERS)
    await expect(header(page).getByRole('link', { name: 'Administração' })).toHaveCount(0)
  })

  test('an account without the role signs in to "Minhas aulas", with the same header as before', async ({ page }) => {
    await page.goto('/entrar')
    await signIn(page, 'ana@exemplo.com')

    await expect(page).toHaveURL('/minhas-aulas')
    await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()
    await expect(header(page).getByRole('link', { name: 'Minhas aulas' })).toBeVisible()
    await expect(header(page).getByRole('navigation')).toHaveCount(0)
    await expect(header(page).getByRole('link', { name: 'Administração' })).toHaveCount(0)
  })
})
