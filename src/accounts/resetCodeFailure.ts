import type { ApiFailure } from '../api/client'
import { describeSendingFailure } from './sendingFailure'
import { describeWait } from './waitTime'

/** O código não confere, com ou sem conta para o e-mail: quantas tentativas restam para o mesmo código. */
export function describeWrongCode({ resetCode: { remainingAttempts } }: ApiFailure): string {
  if (!remainingAttempts) return 'Código inválido.'
  return `Código inválido. Você pode tentar mais ${remainingAttempts === 1 ? '1 vez' : `${remainingAttempts} vezes`}.`
}

/** Por que o código não foi pedido. Cada limite tem o seu texto; o da rede não culpa a pessoa. */
export function describeCodeRequestFailure(failure: ApiFailure): string {
  const wait = describeWait(failure.waitInSeconds)
  switch (failure.resetCode.limit) {
    case 'MINUTE':
      return 'Espere 1 minuto para pedir outro código. O primeiro pode estar a caminho.'
    case 'EMAIL':
      return `Você já pediu muitos códigos. Espere ${wait} e tente de novo.`
    case 'NETWORK':
      return `Muitos códigos foram pedidos nesta rede. Espere ${wait} e tente de novo.`
    case undefined:
      return describeSendingFailure(failure)
  }
}
