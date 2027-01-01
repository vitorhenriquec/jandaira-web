import type { ApiFailure } from '../api/client'
import { describeSendingFailure } from './sendingFailure'
import { describeWait } from './waitTime'

const UNAUTHORIZED = 401
const CONFLICT = 409

export const SENT_AGAIN_MESSAGE = 'Mensagem enviada de novo. Se não achar, olhe também a caixa de spam.'

/** O e-mail já foi confirmado, talvez em outro aparelho: não há o que dizer, só ler a sessão de novo. */
export function isAlreadyConfirmed({ reason, status }: ApiFailure): boolean {
  return reason === 'refused' && status === CONFLICT
}

/** A sessão acabou no servidor: a tela leva a "Entrar", que diz para entrar de novo. */
export function isSessionEnded({ reason, status }: ApiFailure): boolean {
  return reason === 'refused' && status === UNAUTHORIZED
}

/** Por que outra mensagem não foi pedida. */
export function describeConfirmationRequestFailure(failure: ApiFailure): string {
  if (failure.reason === 'limited') {
    return `Espere ${describeWait(failure.waitInSeconds)} para pedir outra mensagem. Olhe também a caixa de spam.`
  }
  return describeSendingFailure(failure)
}
