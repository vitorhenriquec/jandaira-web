import type { AccountRole } from '../api/accounts'
import { ApiFailure } from '../api/client'
import { ROLE_NAMES } from './accountList'

/** O papel que esta tela dá ou tira. Nulo é sem papel. */
export type ReviewerRole = AccountRole['role']

export const ROLE_OPTIONS: { role: ReviewerRole; label: string; help: string }[] = [
  { role: null, label: 'Sem papel', help: 'Escreve e publica as próprias aulas.' },
  { role: 'REVIEWER', label: ROLE_NAMES.REVIEWER, help: 'Também dá parecer em aulas de que não participa.' },
]

export const ALREADY_CHANGED = 'Outra pessoa já mudou o papel desta conta. Nada foi trocado.'

/** O que muda na hora e o texto do botão, quando a conta passa a ter [role]. */
export function describeChange(role: ReviewerRole): { effects: string[]; action: string } {
  if (role === null) {
    return {
      effects: ['Deixa de ver as aulas em revisão.', 'Os pareceres que já deu continuam valendo.'],
      action: 'Tirar o papel de Revisor',
    }
  }
  return {
    effects: [
      'Passa a ver as aulas em revisão, sem o nome de quem escreveu.',
      'Nunca revisa uma aula de que participa.',
    ],
    action: 'Dar o papel de Revisor',
  }
}

/** A mensagem de depois de salvar e de desfazer: diz o papel de agora. */
export function describeSaved({ name, role }: AccountRole): string {
  return role === null
    ? `Pronto. ${name} não tem mais o papel de Revisor. A mudança já vale.`
    : `Pronto. ${name} agora tem o papel de Revisor. A mudança já vale.`
}

export function isAlreadyChanged(failure: unknown): boolean {
  return failure instanceof ApiFailure && failure.status === 409
}

export function describeRoleFailure(failure: unknown): string {
  return failure instanceof ApiFailure && failure.reason === 'offline'
    ? 'Sem internet, não dá para mudar o papel. Tente de novo quando a internet voltar.'
    : 'Não conseguimos falar com a Jandaira. Tente de novo em alguns minutos.'
}
