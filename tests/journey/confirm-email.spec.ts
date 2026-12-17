import { expect, test } from '@playwright/test'
import { newEmail, readLinkCode, signUp } from '../support/realAccount'

const NOTICE = 'Conta criada. Falta confirmar o e-mail.'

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

test('Ana asks for the message again, and only the newer link is valid', async ({ page }) => {
  // A mensagem do cadastro conta no limite de 1 pedido por minuto, e a API real não tem relógio de teste.
  test.setTimeout(180_000)
  const email = newEmail()
  await signUp(page, 'Ana Souza', email)
  const notice = page.getByRole('region', { name: NOTICE })
  const sendAgain = notice.getByRole('button', { name: 'Enviar a mensagem de novo' })
  const previous = await readLinkCode(page, email)

  await sendAgain.click()
  await expect(notice.getByRole('alert')).toHaveText(
    'Espere 1 minuto para pedir outra mensagem. Olhe também a caixa de spam.',
  )
  await page.waitForTimeout(60_000)
  await sendAgain.click()
  await expect(notice.getByRole('status')).toHaveText(
    'Mensagem enviada de novo. Se não achar, olhe também a caixa de spam.',
  )
  const newer = await readLinkCode(page, email, 2)

  await page.goto(`/confirmar-email#${previous}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Este link não vale mais')
  await page.goto(`/confirmar-email#${newer}`)
  await page.getByRole('button', { name: 'Sim, confirmar meu e-mail' }).click()
  await expect(page.getByRole('main')).toContainText('Pronto. Agora você já pode criar aulas.')
})
