import type { ApiFailure } from '../api/client'
import { SHOW_PASSWORD_HINT } from './passwordRule'
import { describeTooManyAttempts } from './waitTime'

const REFUSED_MESSAGE =
  `O e-mail ou a senha não confere. ${SHOW_PASSWORD_HINT} e confira. Letra maiúscula e minúscula fazem diferença.`

/** Por que a Jandaira não deixou entrar. Nada, se o pedido nem foi atendido. */
export function describeRefusal({ reason, waitInSeconds }: ApiFailure): string | undefined {
  if (reason === 'refused') return REFUSED_MESSAGE
  if (reason === 'limited') return describeTooManyAttempts(waitInSeconds)
  return undefined
}
