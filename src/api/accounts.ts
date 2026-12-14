import { ApiFailure, remove, request, send } from './client'
import type { components } from './schema'

export type CreateAccountRequest = components['schemas']['CreateAccountRequest']
export type SignInRequest = components['schemas']['SignInRequest']
export type Session = components['schemas']['Session']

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
