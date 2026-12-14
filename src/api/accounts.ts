import { ApiFailure, remove, request, send } from './client'
import type { components } from './schema'

export type CreateAccountRequest = components['schemas']['CreateAccountRequest']
export type Session = components['schemas']['Session']

/** Cria a conta e já abre a sessão, em um cookie que o código do site não lê. */
export async function createAccount(account: CreateAccountRequest): Promise<Session> {
  const session = await send<Session>('/api/v1/accounts', account)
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
