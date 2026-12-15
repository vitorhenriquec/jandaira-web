import { ApiFailure, post, remove, request, send } from './client'
import type { components } from './schema'

export type CreateAccountRequest = components['schemas']['CreateAccountRequest']
export type SignInRequest = components['schemas']['SignInRequest']
export type Session = components['schemas']['Session']
export type EmailConfirmationDetails = components['schemas']['EmailConfirmationDetails']

/** Cria a conta, abre a sessão em um cookie que o código do site não lê e fecha a que estava aberta neste navegador. */
export function createAccount(account: CreateAccountRequest): Promise<Session> {
  return openSession('/api/v1/accounts', account)
}

/** Abre a conta com e-mail e senha, em um cookie, e fecha a que estava aberta neste navegador. */
export function signIn(credentials: SignInRequest): Promise<Session> {
  return openSession('/api/v1/session', credentials)
}

async function openSession(path: string, content: CreateAccountRequest | SignInRequest): Promise<Session> {
  const session = await send<Session>(path, content)
  if (!session) throw new ApiFailure('server')
  return session
}

/** Nulo quando nenhuma conta está aberta neste navegador. */
export function readSession(): Promise<Session | null> {
  return request<Session>('/api/v1/session')
}

/** Fecha a conta neste navegador. Repetir não dá erro, mesmo que a sessão já tenha acabado. */
export function closeSession(): Promise<void> {
  return remove('/api/v1/session')
}

/**
 * Nome e e-mail da conta do link de confirmação, sem confirmar nada. O código vai no corpo, nunca no endereço.
 * Falha com 'gone' quando o link não vale mais.
 */
export async function readEmailConfirmation(code: string): Promise<EmailConfirmationDetails> {
  const details = await send<EmailConfirmationDetails>('/api/v1/email-confirmation/details', { code })
  if (!details) throw new ApiFailure('server')
  return details
}

/** Confirma o e-mail e gasta o link. Não abre a conta neste navegador. Falha com 'gone' quando o link não vale mais. */
export async function confirmEmail(code: string): Promise<void> {
  await send('/api/v1/email-confirmation', { code })
}

/**
 * Pede outra mensagem de confirmação para a conta aberta. A mensagem sai depois, com um link novo, e o anterior deixa
 * de valer. Falha com 'refused' 409 se o e-mail já está confirmado, 'refused' 401 sem conta aberta e 'limited' com a
 * espera.
 */
export function requestConfirmationEmail(): Promise<void> {
  return post('/api/v1/email-confirmation/requests')
}
