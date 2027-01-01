import { randomUUID } from 'node:crypto'
import { expect, type Page, test } from '@playwright/test'
import { confirmEmail, newEmail, PASSWORD, readRoleNotice, signIn, signUp } from '../support/realAccount'

/**
 * A conta que ganhou o papel pelo comando de jandaira-back, em ./scripts/preparar-administrador.sh. O comando roda
 * fora daqui: o container da jornada não controla o Docker da máquina.
 */
const ADMINISTRATOR = process.env.JANDAIRA_ADMINISTRADOR ?? ''
const usersLink = (page: Page) => page.getByRole('main').getByRole('link', { name: 'Usuários' })

/** Pela própria página: só o navegador conhece o endereço jandaira.localhost. */
const readSession = (page: Page) =>
  page.evaluate(async () => (await (await fetch('/api/v1/session')).json()) as {
    accountId: string
    administrator: boolean
    reviewer: boolean
  })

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

test('Vitor gives Élisa the role of reviewer, she is told by e-mail, and he undoes it', async ({ page, browser }) => {
  const name = `Élisa ${randomUUID().slice(0, 8)}`
  const email = newEmail()
  const elisa = await browser.newPage()
  await signUp(elisa, name, email)
  await expect(elisa.getByText(`Você entrou como ${name}.`)).toBeVisible()
  await confirmEmail(elisa, email)
  const isReviewer = async () => (await readSession(elisa)).reviewer
  expect(await isReviewer()).toBe(false)

  await page.goto('/entrar')
  await signIn(page, ADMINISTRATOR)
  await usersLink(page).click()
  await page.getByLabel('Procurar pelo nome ou e-mail').fill(email)
  await page.getByRole('link', { name: `Mudar papel de ${name}` }).click()
  await page.getByRole('radio', { name: 'Revisor' }).check()
  await page.getByRole('button', { name: 'Dar o papel de Revisor' }).click()

  await expect(page.getByText(`Pronto. ${name} agora tem o papel de Revisor. A mudança já vale.`)).toBeFocused()
  await expect(page.locator('.list > li')).toContainText('Revisor')
  expect(await isReviewer()).toBe(true)
  const notice = await readRoleNotice(page, email, 'Revisor')
  expect(notice).toContain(`Olá, ${name}.`)
  expect(notice).toContain('Sua conta recebeu o papel de Revisor.')
  expect(notice).toContain('Iniciativa independente, sem vínculo com o governo.')

  await page.getByRole('button', { name: 'Desfazer' }).click()

  await expect(page.getByText(`Pronto. ${name} não tem mais o papel de Revisor. A mudança já vale.`)).toBeFocused()
  await expect(page.locator('.list .role')).toHaveCount(0)
  expect(await isReviewer()).toBe(false)
  await elisa.close()
})

test('Vitor gives Rita the role of administrator with his password, she is told by e-mail, and he takes it back', async ({
  page,
  browser,
}) => {
  const name = `Rita ${randomUUID().slice(0, 8)}`
  const email = newEmail()
  const rita = await browser.newPage()
  await signUp(rita, name, email)
  await expect(rita.getByText(`Você entrou como ${name}.`)).toBeVisible()
  await confirmEmail(rita, email)
  const isAdministrator = async () => (await readSession(rita)).administrator
  const password = page.getByLabel('Confirme a sua senha de administrador')

  await page.goto('/entrar')
  await signIn(page, ADMINISTRATOR)
  await usersLink(page).click()
  await page.getByLabel('Procurar pelo nome ou e-mail').fill(email)
  await page.getByRole('link', { name: `Mudar papel de ${name}` }).click()
  await page.getByRole('radio', { name: 'Administrador' }).check()
  await password.fill('Senha#errada1')
  await page.getByRole('button', { name: 'Dar o papel de Administrador' }).click()
  await expect(password).toHaveAccessibleDescription('A senha não está certa. Nada foi mudado.')
  expect(await isAdministrator()).toBe(false)

  await password.fill(PASSWORD)
  await page.getByRole('button', { name: 'Dar o papel de Administrador' }).click()

  await expect(page.getByText(`Pronto. ${name} agora tem o papel de Administrador. A mudança já vale.`)).toBeFocused()
  await expect(page.getByRole('button', { name: 'Desfazer' })).toHaveCount(0)
  expect(await isAdministrator()).toBe(true)
  const notice = await readRoleNotice(page, email, 'Administrador')
  expect(notice).toContain(`Olá, ${name}.`)
  expect(notice).toContain('Sua conta recebeu o papel de Administrador.')

  await page.getByRole('link', { name: `Mudar papel de ${name}` }).click()
  await page.getByRole('radio', { name: 'Sem papel' }).check()
  await password.fill(PASSWORD)
  await page.getByRole('button', { name: 'Tirar o papel de Administrador' }).click()

  await expect(
    page.getByText(`Pronto. ${name} não tem mais o papel de Administrador. A mudança já vale.`),
  ).toBeFocused()
  expect(await isAdministrator()).toBe(false)
  await rita.close()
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

  // A tela esconde, mas quem decide é a API: nem para si mesma ela consegue o papel.
  const { accountId } = await readSession(page)
  const status = await page.evaluate(async (id) => {
    const headers = { 'Content-Type': 'application/json', 'X-Jandaira-Request': '1' }
    const body = JSON.stringify({ role: 'REVIEWER', lastRoleChange: null })
    return (await fetch(`/api/v1/accounts/${id}/role`, { method: 'PUT', headers, body })).status
  }, accountId)
  expect(status).toBe(404)
  expect((await readSession(page)).reviewer).toBe(false)
})
