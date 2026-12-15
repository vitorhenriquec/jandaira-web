import { expect, type Page, test } from '@playwright/test'
import { SimulatedApi } from './support/simulatedApi'

const CODE = 'dGVzdGUtZGUtY29kaWdvLWRvLWxpbmstZGUtY29uZmlybWFy'
const OFFLINE =
  'Sem internet, não dá para continuar. O que você escreveu está aqui. Tente de novo quando a internet voltar.'
const SERVER = 'Não conseguimos falar com a Jandaira. O que você escreveu está aqui. Tente de novo em alguns minutos.'

const title = (page: Page) => page.getByRole('heading', { level: 1 })
const confirmButton = (page: Page) => page.getByRole('button', { name: 'Sim, confirmar meu e-mail' })
const main = (page: Page) => page.getByRole('main')

// Com o service worker ativo, alguns pedidos não passariam pela API simulada.
test.use({ serviceWorkers: 'block' })

let api: SimulatedApi

test.beforeEach(async ({ context }) => {
  api = await SimulatedApi.start(context)
  api.addConfirmationLink(CODE, 'Ana Souza', 'ana@exemplo.com')
})

async function openLink(page: Page, code = CODE) {
  await page.goto(`/confirmar-email#${code}`)
  await expect(title(page)).toHaveText('Confirme seu e-mail')
}

async function expectGone(page: Page) {
  await expect(page).toHaveTitle('Este link não vale mais | Jandaira')
  await expect(title(page)).toHaveText('Este link não vale mais')
  await expect(page.getByText('Se você já confirmou o e-mail, é só entrar.')).toBeFocused()
  await expect(main(page).getByRole('link', { name: 'Entrar' })).toBeVisible()
  // Até a 1.17, a página não cita o botão que ainda não existe.
  await expect(page.locator('body')).not.toContainText('Enviar a mensagem de novo')
}

test.describe('E01-REQ-15: the page of the link', () => {
  test('shows the name and the e-mail of the account and the button, and confirms nothing', async ({ page }) => {
    await openLink(page)

    await expect(page).toHaveTitle('Confirme seu e-mail | Jandaira')
    await expect(title(page)).toBeFocused()
    await expect(main(page)).toContainText('Esta conta da Jandaira foi criada com os dados abaixo. São seus?')
    await expect(main(page)).toContainText('Nome: Ana Souza')
    await expect(main(page)).toContainText('E-mail: ana@exemplo.com')
    await expect(confirmButton(page)).toBeVisible()
    await expect(main(page)).toContainText(
      'Não foi você que criou a conta? Feche esta página. O e-mail não será confirmado.',
    )
    await expect(page.getByRole('contentinfo')).toContainText('Iniciativa independente, sem vínculo com o governo.')
    expect(api.receivedConfirmationRequests.map(({ url }) => new URL(url).pathname)).toEqual([
      '/api/v1/email-confirmation/details',
    ])
  })

  test('AD-31: the code goes only in the body of the request, never in the address', async ({ page }) => {
    await openLink(page)
    await confirmButton(page).click()
    await expect(title(page)).toHaveText('E-mail confirmado')

    expect(api.receivedConfirmationRequests).toHaveLength(2)
    for (const { url, body } of api.receivedConfirmationRequests) {
      expect(url).not.toContain(CODE)
      expect(body).toEqual({ code: CODE })
    }
    expect(api.receivedHeaders.every((headers) => headers['x-jandaira-request'] === '1')).toBe(true)
  })

  test('confirming says it is done and offers "Entrar", without opening the account', async ({ page, context }) => {
    await openLink(page)
    await confirmButton(page).click()

    await expect(page).toHaveTitle('E-mail confirmado | Jandaira')
    await expect(title(page)).toHaveText('E-mail confirmado')
    await expect(title(page)).toBeFocused()
    await expect(main(page)).toContainText('Pronto. Agora você já pode criar aulas.')
    await main(page).getByRole('link', { name: 'Entrar' }).click()
    await expect(page).toHaveURL('/entrar')
    expect(await context.cookies()).toEqual([])
  })

  test('Enter on the button confirms', async ({ page }) => {
    await openLink(page)
    await confirmButton(page).focus()
    await page.keyboard.press('Enter')

    await expect(title(page)).toHaveText('E-mail confirmado')
  })

  test('says it is confirming while the API answers, and a second touch sends nothing', async ({ page }) => {
    await openLink(page)
    const release = api.holdConfirmations()

    await confirmButton(page).click()
    await expect(page.getByRole('status')).toHaveText('Confirmando seu e-mail…')
    await confirmButton(page).click()
    release()

    await expect(title(page)).toHaveText('E-mail confirmado')
    const confirmations = api.receivedConfirmationRequests.filter(({ url }) => !url.endsWith('/details'))
    expect(confirmations).toHaveLength(1)
  })

  test('with the same account open in this browser, it offers "Ir para Minhas aulas"', async ({ page }) => {
    api.openAccount('Ana Souza', 'ana', { email: 'ana@exemplo.com', emailConfirmed: false })
    await openLink(page)
    await confirmButton(page).click()

    await expect(main(page)).toContainText('Pronto. Agora você já pode criar aulas.')
    await expect(main(page).getByRole('link', { name: 'Entrar' })).toHaveCount(0)
    await main(page).getByRole('link', { name: 'Ir para Minhas aulas' }).click()

    await expect(page).toHaveURL('/minhas-aulas')
    await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()
    await expect(page.getByText('Conta criada. Falta confirmar o e-mail.')).toHaveCount(0)
  })

  test('with another account open in this browser, it offers "Entrar"', async ({ page }) => {
    api.openAccount('Bia Lima', 'bia', { email: 'bia@exemplo.com', emailConfirmed: false })
    await openLink(page)
    await confirmButton(page).click()

    await expect(main(page)).toContainText('Pronto. Agora você já pode criar aulas.')
    await expect(main(page).getByRole('link', { name: 'Entrar' })).toBeVisible()
    await expect(main(page).getByRole('link', { name: 'Ir para Minhas aulas' })).toHaveCount(0)
  })
})

test.describe('E01-REQ-19: a link that is no longer valid', () => {
  test('the same link touched again says it is no longer valid, with the focus on the message', async ({ page }) => {
    await openLink(page)
    await confirmButton(page).click()
    await expect(title(page)).toHaveText('E-mail confirmado')

    await page.reload()
    await expectGone(page)
  })

  test('an unknown code says it is no longer valid', async ({ page }) => {
    await page.goto('/confirmar-email#codigo-inventado')
    await expectGone(page)
  })

  test('a link without a code says it is no longer valid, and asks nothing to the API', async ({ page }) => {
    await page.goto('/confirmar-email')
    await expectGone(page)
    expect(api.receivedConfirmationRequests).toEqual([])
  })

  test('a link used in another tab while this one was open says it is no longer valid', async ({ page, context }) => {
    await openLink(page)
    const otherTab = await context.newPage()
    await openLink(otherTab)
    await confirmButton(otherTab).click()
    await expect(title(otherTab)).toHaveText('E-mail confirmado')

    await confirmButton(page).click()
    await expectGone(page)
  })
})

test.describe('without internet or with the server down', () => {
  test('without internet, the button stays and confirms when the internet is back', async ({ page }) => {
    await openLink(page)
    await api.setOffline(true)
    await confirmButton(page).click()

    await expect(page.getByRole('alert')).toHaveText(OFFLINE)
    await expect(confirmButton(page)).toBeVisible()

    await api.setOffline(false)
    await confirmButton(page).click()
    await expect(title(page)).toHaveText('E-mail confirmado')
  })

  test('with the server down, the button stays and confirms when it comes back', async ({ page }) => {
    await openLink(page)
    api.goDown()
    await confirmButton(page).click()

    await expect(page.getByRole('alert')).toHaveText(SERVER)
    await expect(confirmButton(page)).toBeVisible()

    api.comeBack()
    await confirmButton(page).click()
    await expect(title(page)).toHaveText('E-mail confirmado')
  })

  test('opening the link with the server down offers to try again', async ({ page }) => {
    api.goDown()
    await page.goto(`/confirmar-email#${CODE}`)

    await expect(title(page)).toHaveText('Confirme seu e-mail')
    await expect(main(page)).toContainText(SERVER)
    await expect(confirmButton(page)).toHaveCount(0)

    api.comeBack()
    await page.getByRole('button', { name: 'Tentar de novo' }).click()
    await expect(confirmButton(page)).toBeVisible()
    await expect(main(page)).toContainText('E-mail: ana@exemplo.com')
  })
})
