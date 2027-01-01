import { randomUUID } from 'node:crypto'
import { type BrowserContext, expect, type Page } from '@playwright/test'

export const PASSWORD = 'Bola#73fim'

/** ".invalid" nunca é um endereço de verdade. O README ensina a apagar estas contas. */
export const newEmail = () => `jornada-${randomUUID()}@jandaira.invalid`

/** Preenche e envia "Entrar", que já precisa estar na tela. */
export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.getByLabel('Seu e-mail').fill(email)
  await page.getByLabel('Sua senha').fill(password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
}

/** Cria uma conta de verdade, pela tela, a partir da página inicial. */
export async function signUp(page: Page, name: string, email: string) {
  await page.goto('/')
  await page.getByRole('banner').getByRole('link', { name: 'Criar conta' }).click()
  await page.getByLabel('Seu nome').fill(name)
  await page.getByLabel('Seu e-mail').fill(email)
  await page.getByLabel('Crie uma senha').fill(PASSWORD)
  await page.getByLabel('Escreva a senha de novo').fill(PASSWORD)
  await page.getByRole('button', { name: 'Criar conta' }).click()
}

// Na rede do Caddy, o Mailpit de jandaira-infra atende por este nome.
const MAILBOX = process.env.JANDAIRA_CAIXA ?? 'http://mailpit:8025'

/**
 * Espera chegarem ao Mailpit [count] mensagens de confirmação e devolve o código que vem depois do `#` do link da
 * mais nova.
 */
export async function readLinkCode(page: Page, email: string, count = 1): Promise<string> {
  let code = ''
  await expect(async () => {
    const query = encodeURIComponent(`to:"${email}"`)
    const found = await (await page.request.get(`${MAILBOX}/api/v1/search?query=${query}`)).json()
    expect(found.messages).toHaveLength(count)
    // O Mailpit devolve da mais nova para a mais velha.
    const message = await (await page.request.get(`${MAILBOX}/api/v1/message/${found.messages[0].ID}`)).json()
    code = /\/confirmar-email#(\S+)/.exec(message.Text)?.[1] ?? ''
    expect(code).not.toBe('')
  }).toPass({ timeout: 60_000 })
  return code
}

/**
 * Espera chegarem ao Mailpit [count] mensagens "Código para trocar sua senha" e devolve o código da mais nova, como a
 * mensagem o escreve: "482 913".
 */
export async function readResetCode(page: Page, email: string, count = 1): Promise<string> {
  let code = ''
  await expect(async () => {
    const query = encodeURIComponent(`to:"${email}" subject:"Código para trocar sua senha"`)
    const found = await (await page.request.get(`${MAILBOX}/api/v1/search?query=${query}`)).json()
    expect(found.messages).toHaveLength(count)
    const message = await (await page.request.get(`${MAILBOX}/api/v1/message/${found.messages[0].ID}`)).json()
    expect(message.Subject).not.toMatch(/\d/)
    code = /^(\d{3} \d{3})\r?$/m.exec(message.Text)?.[1] ?? ''
    expect(code).not.toBe('')
  }).toPass({ timeout: 60_000 })
  return code
}

/** Espera chegar ao Mailpit a mensagem do papel novo e devolve o texto dela. */
export async function readRoleNotice(page: Page, email: string, role: 'Revisor' | 'Administrador'): Promise<string> {
  let text = ''
  await expect(async () => {
    const query = encodeURIComponent(`to:"${email}" subject:"Você agora é ${role} na Jandaira"`)
    const found = await (await page.request.get(`${MAILBOX}/api/v1/search?query=${query}`)).json()
    expect(found.messages).toHaveLength(1)
    text = (await (await page.request.get(`${MAILBOX}/api/v1/message/${found.messages[0].ID}`)).json()).Text
  }).toPass({ timeout: 60_000 })
  return text
}

/** Confirma o e-mail pelo link da mensagem, como a pessoa faz. */
export async function confirmEmail(page: Page, email: string) {
  await page.goto(`/confirmar-email#${await readLinkCode(page, email)}`)
  await page.getByRole('button', { name: 'Sim, confirmar meu e-mail' }).click()
  await expect(page.getByRole('main')).toContainText('Pronto. Agora você já pode criar aulas.')
}

const SESSION_COOKIE = '__Host-jandaira-session'

export async function readSessionCode(context: BrowserContext): Promise<string> {
  const cookie = (await context.cookies()).find(({ name }) => name === SESSION_COOKIE)
  if (!cookie) throw new Error('A conta precisa estar aberta')
  return cookie.value
}

/** Espera a API encerrar a sessão, o que apaga o cookie, e tenta usar o código antigo. */
export async function expectOldCodeRefused(page: Page, context: BrowserContext, code: string) {
  await expect.poll(() => context.cookies()).toEqual([])
  const { hostname: domain } = new URL(page.url())
  const cookie = { name: SESSION_COOKIE, value: code, domain, path: '/', secure: true, httpOnly: true }
  await context.addCookies([{ ...cookie, sameSite: 'Lax' }])
  expect((await context.cookies()).map(({ value }) => value)).toEqual([code])
  expect(await page.evaluate(async () => (await fetch('/api/v1/session')).status)).toBe(204)
}
