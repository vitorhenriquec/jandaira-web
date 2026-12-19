import type { ApiFailure } from '../api/client'

/** Por que uma lista não abriu, com o que fazer. */
export function describeListFailure({ reason }: ApiFailure): string {
  return reason === 'offline'
    ? 'Sem internet, não dá para ver a lista. Tente de novo quando a internet voltar.'
    : 'Não conseguimos falar com a Jandaira. Tente de novo em alguns minutos.'
}
