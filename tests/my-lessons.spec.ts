import { expect, type Page, test } from '@playwright/test'
import { SimulatedApi } from './support/simulatedApi'

const NOTICE_TITLE = 'Conta criada. Falta confirmar o e-mail.'

const notice = (page: Page) => page.getByRole('region', { name: NOTICE_TITLE })

// Com o service worker ativo, alguns pedidos não passariam pela API simulada.
test.use({ serviceWorkers: 'block' })

let api: SimulatedApi

test.beforeEach(async ({ context }) => {
  api = await SimulatedApi.start(context)
})

async function openMyLessons(page: Page) {
  await page.goto('/minhas-aulas')
  await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()
}

test.describe('E01-REQ-16: the notice of the e-mail to confirm', () => {
  test('an account without the e-mail confirmed sees the notice, with its e-mail and what to do', async ({ page }) => {
    api.openAccount('Ana Souza', 'ana', { email: 'ana.souza@exemplo.com', emailConfirmed: false })
    await openMyLessons(page)

    await expect(notice(page).getByRole('heading', { level: 2 })).toHaveText(NOTICE_TITLE)
    await expect(notice(page)).toContainText(
      'Enviamos uma mensagem para ana.souza@exemplo.com. Abra a mensagem e toque em "Confirmar meu e-mail".',
    )
    await expect(notice(page)).toContainText('Até lá, você pode ler as aulas publicadas, mas não pode criar uma aula.')
    await expect(notice(page)).toContainText('O e-mail está errado? Saia e crie outra conta com o e-mail certo.')
    // Até a 1.17, o aviso não cita o botão que ainda não existe.
    await expect(page.locator('body')).not.toContainText('Enviar a mensagem de novo')
  })

  test('the notice has no way to be closed', async ({ page }) => {
    api.openAccount('Ana Souza', 'ana', { emailConfirmed: false })
    await openMyLessons(page)

    await expect(notice(page)).toBeVisible()
    await expect(notice(page).getByRole('button')).toHaveCount(0)
    await expect(notice(page).getByRole('link')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(notice(page)).toBeVisible()
  })

  test('a new account goes to "Minhas aulas" with the notice', async ({ page }) => {
    await page.goto('/criar-conta')
    await page.getByLabel('Seu nome').fill('Ana Souza')
    await page.getByLabel('Seu e-mail').fill('ana@exemplo.com')
    await page.getByLabel('Crie uma senha').fill('Bola#73fim')
    await page.getByLabel('Escreva a senha de novo').fill('Bola#73fim')
    await page.getByRole('button', { name: 'Criar conta' }).click()

    await expect(page).toHaveURL('/minhas-aulas')
    await expect(notice(page)).toContainText('Enviamos uma mensagem para ana@exemplo.com.')
  })

  test('an account with the e-mail confirmed sees no notice', async ({ page }) => {
    api.openAccount('Ana Souza')
    await openMyLessons(page)

    await expect(page.getByText(NOTICE_TITLE)).toHaveCount(0)
  })

  test('after confirming in another device, the notice is gone when she comes back to "Minhas aulas"', async ({
    page,
  }) => {
    api.openAccount('Ana Souza', 'ana', { emailConfirmed: false })
    await openMyLessons(page)
    await expect(notice(page)).toBeVisible()

    api.confirmElsewhere()
    await page.getByRole('link', { name: 'Jandaira' }).click()
    await expect(page).toHaveTitle('Início | Jandaira')
    await page.getByRole('banner').getByRole('link', { name: 'Minhas aulas' }).click()

    await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()
    await expect(page.getByText(NOTICE_TITLE)).toHaveCount(0)
  })
})
