import { ApiFailure, post, put, remove, request, send } from './client'
import type { components, operations } from './schema'

export type CreateAccountRequest = components['schemas']['CreateAccountRequest']
export type SignInRequest = components['schemas']['SignInRequest']
export type Session = components['schemas']['Session']
export type EmailConfirmationDetails = components['schemas']['EmailConfirmationDetails']
export type ListedAccount = components['schemas']['ListedAccount']
export type AccountPage = components['schemas']['AccountPage']
export type AccountQuery = NonNullable<operations['listAccounts']['parameters']['query']>
export type AccountRole = components['schemas']['AccountRole']
export type ChangeRoleRequest = components['schemas']['ChangeRoleRequest']
export type PasswordResetCodeCheck = components['schemas']['PasswordResetCodeCheck']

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

/**
 * Pede o código de troca de senha. A resposta é a mesma com ou sem conta para o e-mail, que vai só no corpo. Falha com
 * 'refused' 422 se o e-mail está fora da regra, e com 'limited' depois de pedidos demais, com a espera e o limite que
 * barrou. O pedido recusado não conta, e o código atual continua como estava.
 */
export async function requestPasswordResetCode(email: string): Promise<void> {
  await send('/api/v1/password-reset/requests', { email })
}

/**
 * Confere o código. Se ele vale, a API grava num cookie próprio, que o site não lê, a permissão de trocar a senha por
 * 15 minutos, sem abrir a conta. Falha com 'refused' 422 se o código não confere, com as tentativas que restam, e com
 * 'gone' se ele venceu, já foi usado, foi trocado por um mais novo ou chegou a 5 erros, ou se ninguém pediu código.
 */
export async function checkPasswordResetCode(check: PasswordResetCodeCheck): Promise<void> {
  await send('/api/v1/password-reset/code', check)
}

/**
 * Troca a senha com a permissão do cookie e fecha a conta em todos os aparelhos, sem abrir outra. Falha com 'refused'
 * 422 se a senha está fora da regra, e a permissão continua; e com 'gone' se a permissão acabou.
 */
export async function changePasswordByCode(password: string): Promise<void> {
  await send('/api/v1/password-reset/password', { password })
}

/**
 * A lista de usuários, só para o administrador. Falha com 'refused' 401 sem conta aberta e 'not-found' se a conta não
 * tem, ou não tem mais, o papel.
 */
export async function listAccounts(query: AccountQuery, signal: AbortSignal): Promise<AccountPage> {
  const given = Object.entries(query).filter(([, value]) => value !== undefined)
  const parameters = new URLSearchParams(given.map(([name, value]) => [name, `${value}`]))
  const page = await request<AccountPage>(`/api/v1/accounts?${parameters}`, { signal })
  if (!page) throw new ApiFailure('server')
  return page
}

/**
 * Uma conta para "Mudar papel", só para o administrador. Falha com 'refused' 401 sem conta aberta e 'not-found' se a
 * conta aberta não tem o papel, ou se a pedida não existe.
 */
export async function readAccountRole(accountId: string, signal: AbortSignal): Promise<AccountRole> {
  const account = await request<AccountRole>(accountPath(accountId), { signal })
  if (!account) throw new ApiFailure('server')
  return account
}

/**
 * Dá, troca ou tira o papel e devolve a conta como ficou. Com o papel de Administrador, o pedido leva a senha de quem
 * muda, só no corpo. Falha como a leitura; com 'refused' 409 se o papel mudou depois do `lastRoleChange` do pedido;
 * com 'refused' 422 se a senha não confere, ou se é a única conta de administrador, o que `fieldErrors` diz; e com
 * 'limited' depois de muitas senhas erradas. Em todas, a conta de quem muda continua aberta.
 */
export async function changeRole(accountId: string, change: ChangeRoleRequest): Promise<AccountRole> {
  const account = await put<AccountRole>(`${accountPath(accountId)}/role`, change)
  if (!account) throw new ApiFailure('server')
  return account
}

// O identificador vem do endereço da tela, que qualquer pessoa pode montar.
const accountPath = (accountId: string) => `/api/v1/accounts/${encodeURIComponent(accountId)}`
