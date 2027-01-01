import type { components } from './schema'

export type FieldError = components['schemas']['FieldError']
export type ResetCodeLimit = components['schemas']['ResetCodeLimit']
export type SignUpLimit = components['schemas']['SignUpLimit']
type Problem = components['schemas']['Problem']
type WrongResetCodeProblem = components['schemas']['WrongResetCodeProblem']
type TooManyResetCodesProblem = components['schemas']['TooManyResetCodesProblem']
type TooManySignUpsProblem = components['schemas']['TooManySignUpsProblem']

// O cálculo do resumo da senha e uma internet lenta cabem com folga neste tempo.
const TIMEOUT_IN_MS = 20_000

// Proteção CSRF: outro site não consegue mandar este cabeçalho.
const CSRF_PROTECTION = { 'X-Jandaira-Request': '1' }

// A API entendeu o pedido e disse não: e-mail ou senha que não confere, e-mail já usado, campo fora da regra.
const REFUSAL_STATUSES = [401, 409, 422]
const TOO_MANY_REQUESTS = 429
// O que a API conhecia não vale mais, como o link de confirmação usado, vencido, trocado ou desconhecido.
const GONE = 410
// O que foi pedido não existe para esta conta, como uma tela do administrador para quem não tem o papel.
const NOT_FOUND = 404

/** O que só algumas recusas trazem. */
interface RefusalDetails {
  /** Só no código errado: quantas tentativas restam. */
  remainingAttempts?: number
  /** Só no pedido de código e no cadastro recusados por excesso: qual limite barrou. */
  limit?: ResetCodeLimit | SignUpLimit
}

/** Por que um pedido à API não deu certo: cada motivo tem a sua mensagem na tela. */
export class ApiFailure extends Error {
  constructor(
    readonly reason: 'offline' | 'server' | 'refused' | 'limited' | 'gone' | 'not-found',
    readonly fieldErrors: FieldError[] = [],
    /** Só em 'limited': quanto falta para poder tentar de novo. */
    readonly waitInSeconds = 0,
    /** Só em 'refused' e em 'server' com resposta: o código dela, para quem precisa separar 401 de 409, ou ver o 403. */
    readonly status = 0,
    readonly details: RefusalDetails = {},
  ) {
    super(`A API não atendeu ao pedido: ${reason}`)
  }
}

/**
 * Lê o corpo já aberto, ou nulo se a resposta não tem corpo, como 204 e 202. Com `signal`, quem pediu pode desistir:
 * o pedido falha, e quem desistiu ignora a falha.
 */
export async function request<Body>(path: string, options: RequestInit = {}): Promise<Body | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_IN_MS)
  const giveUp = () => controller.abort()
  options.signal?.addEventListener('abort', giveUp)
  try {
    const response = await fetch(path, { ...options, signal: controller.signal })
    if (!response.ok) throw await toFailure(response)
    const body = await response.text()
    return body === '' ? null : (JSON.parse(body) as Body)
  } catch (error) {
    if (error instanceof ApiFailure) throw error
    // Sem resposta, resposta incompleta ou que não é da API. O navegador só sabe dizer se há rede.
    throw new ApiFailure(navigator.onLine ? 'server' : 'offline')
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', giveUp)
  }
}

export function send<Body>(path: string, content: unknown): Promise<Body | null> {
  return sendWith<Body>('POST', path, content)
}

/** Troca o que está no endereço. Repetir o mesmo pedido não troca de novo. */
export function put<Body>(path: string, content: unknown): Promise<Body | null> {
  return sendWith<Body>('PUT', path, content)
}

function sendWith<Body>(method: 'POST' | 'PUT', path: string, content: unknown): Promise<Body | null> {
  return request<Body>(path, {
    method,
    headers: { 'Content-Type': 'application/json', ...CSRF_PROTECTION },
    body: JSON.stringify(content),
  })
}

/** Envio sem corpo: o pedido é o próprio endereço, e a conta vem no cookie. */
export async function post(path: string): Promise<void> {
  await request(path, { method: 'POST', headers: CSRF_PROTECTION })
}

export async function remove(path: string): Promise<void> {
  await request(path, { method: 'DELETE', headers: CSRF_PROTECTION })
}

async function toFailure(response: Response): Promise<ApiFailure> {
  if (response.status === TOO_MANY_REQUESTS) return toLimitFailure(response)
  if (response.status === GONE) return new ApiFailure('gone')
  if (response.status === NOT_FOUND) return new ApiFailure('not-found')
  if (!REFUSAL_STATUSES.includes(response.status)) return toServerFailure(response)
  const { errors, remainingAttempts } = (await response.json()) as Problem & Partial<WrongResetCodeProblem>
  return new ApiFailure('refused', errors, 0, response.status, { remainingAttempts })
}

const toServerFailure = ({ status }: Response) => new ApiFailure('server', [], 0, status)

/** Sem saber quanto falta, a tela não tem o que dizer sobre a espera: vale como falha do servidor. */
async function toLimitFailure(response: Response): Promise<ApiFailure> {
  const seconds = Number(response.headers.get('Retry-After'))
  if (!Number.isInteger(seconds) || seconds <= 0) return toServerFailure(response)
  // O corpo só diz qual limite barrou. Sem ele, ou ilegível, a espera do cabeçalho continua valendo.
  const problem = (await response.json().catch(() => null)) as Partial<
    TooManyResetCodesProblem | TooManySignUpsProblem
  > | null
  return new ApiFailure('limited', [], seconds, 0, { limit: problem?.limit })
}
