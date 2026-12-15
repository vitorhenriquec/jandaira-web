import { expect, type Page, test } from '@playwright/test'
import { newEmail, signUp } from '../support/realAccount'

// Na rede do Caddy, o Mailpit de jandaira-infra atende por este nome.
const MAILBOX = process.env.JANDAIRA_CAIXA ?? 'http://mailpit:8025'
const NOTICE = 'Conta criada. Falta confirmar o e-mail.'

/** Espera a mensagem de confirmação chegar ao Mailpit e devolve o código que vem depois do `#` do link. */
async function readLinkCode(page: Page, email: string): Promise<string> {
  let code = ''
  await expect(async () => {
    const query = encodeURIComponent(`to:"${email}"`)
    const found = await (await page.request.get(`${MAILBOX}/api/v1/search?query=${query}`)).json()
    const message = await (await page.request.get(`${MAILBOX}/api/v1/message/${found.messages[0].ID}`)).json()
    code = /\/confirmar-email#(\S+)/.exec(message.Text)?.[1] ?? ''
    expect(code).not.toBe('')
  }).toPass({ timeout: 60_000 })
  return code
}

test('Ana sees the notice, confirms by the link, and the notice is gone', async ({ page }) => {
  const email = newEmail()
  await signUp(page, 'Ana Souza', email)
  await expect(page.getByRole('region', { name: NOTICE })).toContainText(email)
  const code = await readLinkCode(page, email)

  await page.goto(`/confirmar-email#${code}`)
  await expect(page.getByRole('main')).toContainText(`E-mail: ${email}`)
  await page.getByRole('button', { name: 'Sim, confirmar meu e-mail' }).click()
  await expect(page.getByRole('main')).toContainText('Pronto. Agora você já pode criar aulas.')
  await page.getByRole('link', { name: 'Ir para Minhas aulas' }).click()

  await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()
  await expect(page.getByText(NOTICE)).toHaveCount(0)

  await page.goto(`/confirmar-email#${code}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Este link não vale mais')
})
