import type { ApiFailure } from '../api/client'

const OFFLINE_MESSAGE =
  'Sem internet, não dá para continuar. O que você escreveu está aqui. Tente de novo quando a internet voltar.'
const SERVER_MESSAGE =
  'Não conseguimos falar com a Jandaira. O que você escreveu está aqui. Tente de novo em alguns minutos.'

/** Por que um formulário não chegou à Jandaira. Vale para criar a conta e para entrar. */
export function describeSendingFailure({ reason }: ApiFailure): string {
  return reason === 'offline' ? OFFLINE_MESSAGE : SERVER_MESSAGE
}
