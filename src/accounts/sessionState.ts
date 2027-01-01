import type { Session } from '../api/accounts'

export type SessionState =
  | { status: 'loading' }
  // O identificador diz se a conta é a mesma: duas pessoas podem ter o mesmo nome.
  | {
      status: 'open'
      accountId: string
      accountName: string
      accountEmail: string
      emailConfirmed: boolean
      // Lido da API a cada página: o papel dado agora vale sem entrar de novo.
      administrator: boolean
    }
  | { status: 'closed' }
  // A pessoa saiu da conta que estava aberta nesta aba, por um toque em "Sair" ou porque outra pessoa entrou.
  | { status: 'signed-out' }
  // Não deu para perguntar à API, então não sabemos se há conta aberta.
  | { status: 'unavailable' }

/** Nulo quando nenhuma conta está aberta neste navegador. */
export type SessionAnswer = Session | null | 'unavailable'

export function openState(session: Session): SessionState {
  const { accountId, accountName, accountEmail, emailConfirmed, administrator } = session
  return { status: 'open', accountId, accountName, accountEmail, emailConfirmed, administrator }
}

/**
 * Uma aba com conta aberta nunca troca de pessoa em silêncio: se há outra conta no lugar da dela, ela saiu.
 * Se não há nenhuma, a sessão acabou sem "Sair", como na troca da senha em outro aparelho, e ela entra de novo.
 * Há dúvida quando outra aba avisou que a conta pode ter mudado.
 */
export function stateAfterAnswer(previous: SessionState, answer: SessionAnswer, isInDoubt = false): SessionState {
  if (answer === 'unavailable') {
    // Uma falha passageira não apaga o que já sabíamos, a não ser que isso esteja em dúvida.
    return previous.status === 'loading' || isInDoubt ? { status: 'unavailable' } : previous
  }
  if (previous.status === 'open' && answer && previous.accountId !== answer.accountId) return { status: 'signed-out' }
  return answer ? openState(answer) : { status: 'closed' }
}
