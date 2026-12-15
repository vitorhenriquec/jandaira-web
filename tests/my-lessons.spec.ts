import { expect, type Page, test } from '@playwright/test'
import { SimulatedApi } from './support/simulatedApi'

const NOTICE_TITLE = 'Conta criada. Falta confirmar o e-mail.'

const SENT_AGAIN = 'Mensagem enviada de novo. Se não achar, olhe também a caixa de spam.'
const OFFLINE =
  'Sem internet, não dá para continuar. O que você escreveu está aqui. Tente de novo quando a internet voltar.'
const SERVER = 'Não conseguimos falar com a Jandaira. O que você escreveu está aqui. Tente de novo em alguns minutos.'

const notice = (page: Page) => page.getByRole('region', { name: NOTICE_TITLE })
const sendAgain = (page: Page) => notice(page).getByRole('button', { name: 'Enviar a mensagem de novo' })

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
    await expect(sendAgain(page)).toBeVisible()
  })

  test('the notice has no way to be closed', async ({ page }) => {
    api.openAccount('Ana Souza', 'ana', { emailConfirmed: false })
    await openMyLessons(page)

    await expect(notice(page)).toBeVisible()
    // O único botão pede outra mensagem.
    await expect(notice(page).getByRole('button')).toHaveText(['Enviar a mensagem de novo'])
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

test.describe('E01-REQ-17: "Enviar a mensagem de novo"', () => {
  test.beforeEach(async ({ page }) => {
    api.openAccount('Ana Souza', 'ana', { emailConfirmed: false })
    await openMyLessons(page)
  })

  test('asks for another message and says so, without taking the focus from the button', async ({ page }) => {
    await sendAgain(page).focus()
    await page.keyboard.press('Enter')

    await expect(notice(page).getByRole('status')).toHaveText(SENT_AGAIN)
    await expect(sendAgain(page)).toBeFocused()
    expect(api.receivedConfirmationEmailRequests).toHaveLength(1)
    expect(api.receivedConfirmationEmailRequests[0]?.['x-jandaira-request']).toBe('1')
    await expect(notice(page).getByRole('alert')).toBeEmpty()
  })

  test('shows that it is sending, and two quick taps ask only once', async ({ page }) => {
    const release = api.holdConfirmationEmails()
    await sendAgain(page).dblclick()

    await expect(notice(page).getByRole('status')).toHaveText('Enviando a mensagem…')
    release()
    await expect(notice(page).getByRole('status')).toHaveText(SENT_AGAIN)
    expect(api.receivedConfirmationEmailRequests).toHaveLength(1)
  })

  for (const [seconds, wait] of [
    [30, '1 minuto'],
    [59 * 60, '59 minutos'],
    [24 * 60 * 60 - 60, '24 horas'],
  ] as const) {
    test(`after too many requests, says to wait ${wait} and keeps the button`, async ({ page }) => {
      api.limitConfirmationEmails(seconds)
      await sendAgain(page).focus()
      await page.keyboard.press('Enter')

      await expect(notice(page).getByRole('alert')).toHaveText(
        `Espere ${wait} para pedir outra mensagem. Olhe também a caixa de spam.`,
      )
      await expect(sendAgain(page)).toBeFocused()
      await expect(notice(page).getByRole('status')).toBeEmpty()
    })
  }

  test('a new request clears the previous refusal', async ({ page }) => {
    api.limitConfirmationEmails(30)
    await sendAgain(page).click()
    await expect(notice(page).getByRole('alert')).not.toBeEmpty()

    api.resetConfirmationEmails()
    await sendAgain(page).click()

    await expect(notice(page).getByRole('status')).toHaveText(SENT_AGAIN)
    await expect(notice(page).getByRole('alert')).toBeEmpty()
  })

  test('confirmed in another device, the notice is gone', async ({ page }) => {
    api.confirmElsewhere()
    await sendAgain(page).click()

    await expect(page.getByText(NOTICE_TITLE)).toHaveCount(0)
    await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()
    await expect(page.getByRole('heading', { level: 1, name: 'Minhas aulas' })).toBeFocused()
  })

  test('when the session is over, leads to "Entrar", which says to sign in again', async ({ page }) => {
    api.endSession()
    await sendAgain(page).click()

    await expect(page).toHaveTitle('Entrar | Jandaira')
    await expect(page.getByRole('heading', { level: 1, name: 'Entrar' })).toBeVisible()
    await expect(page.getByText('Entre de novo para continuar.')).toBeVisible()
  })

  test('without internet, says so and keeps the button', async ({ page }) => {
    await api.setOffline(true)
    await sendAgain(page).click()

    await expect(notice(page).getByRole('alert')).toHaveText(OFFLINE)
    await expect(sendAgain(page)).toBeVisible()
  })

  test('with the server down, says so and keeps the button', async ({ page }) => {
    api.goDown()
    await sendAgain(page).click()

    await expect(notice(page).getByRole('alert')).toHaveText(SERVER)
    await expect(sendAgain(page)).toBeVisible()
  })
})
