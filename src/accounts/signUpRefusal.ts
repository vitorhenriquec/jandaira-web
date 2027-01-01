import type { ApiFailure } from '../api/client'
import { describeTooManyAttempts, describeWait } from './waitTime'

/**
 * Por que a rede precisa esperar para criar a conta. Nada, se não foi um limite. Só o limite das contas fala em contas
 * criadas: nos outros casos, ou sem saber qual barrou, isso poderia ser falso.
 */
export function describeSignUpRefusal({ reason, waitInSeconds, details }: ApiFailure): string | undefined {
  if (reason !== 'limited') return undefined
  if (details.limit !== 'ACCOUNTS') return describeTooManyAttempts(waitInSeconds)
  return `Muitas contas foram criadas nesta rede. Espere ${describeWait(waitInSeconds)} e tente de novo.`
}
