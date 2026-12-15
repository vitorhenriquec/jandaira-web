import type { ApiFailure } from '../api/client'
import { SHOW_PASSWORD_HINT } from './passwordRule'

const REFUSED_MESSAGE =
  `O e-mail ou a senha não confere. ${SHOW_PASSWORD_HINT} e confira. Letra maiúscula e minúscula fazem diferença.`

/** Por que a Jandaira não deixou entrar. Nada, se o pedido nem foi atendido. */
export function describeRefusal({ reason, waitInSeconds }: ApiFailure): string | undefined {
  if (reason === 'refused') return REFUSED_MESSAGE
  if (reason === 'limited') return `Foram muitas tentativas. Espere ${describeMinutes(waitInSeconds)} e tente de novo.`
  return undefined
}

/** Para cima: quem espera os minutos que leu já pode entrar. */
function describeMinutes(seconds: number): string {
  const minutes = Math.ceil(seconds / 60)
  return minutes === 1 ? '1 minuto' : `${minutes} minutos`
}
