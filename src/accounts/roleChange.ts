import type { AccountRole } from '../api/accounts'
import { ApiFailure } from '../api/client'
import { ROLE_NAMES } from './accountList'

/** O papel de uma conta. Nulo é sem papel. */
export type ChosenRole = AccountRole['role']

export const ROLE_OPTIONS: { role: ChosenRole; label: string; help: string }[] = [
  { role: null, label: 'Sem papel', help: 'Escreve e publica as próprias aulas.' },
  { role: 'REVIEWER', label: ROLE_NAMES.REVIEWER, help: 'Também dá parecer em aulas de que não participa.' },
  { role: 'ADMINISTRATOR', label: ROLE_NAMES.ADMINISTRATOR, help: 'Só administra. Não escreve nem revisa aulas.' },
]

export const ALREADY_CHANGED = 'Outra pessoa já mudou o papel desta conta. Nada foi trocado.'
export const EMPTY_PASSWORD = 'Escreva a sua senha para mudar o papel.'
const WRONG_PASSWORD = 'A senha não está certa. Nada foi mudado.'

const GAINS = {
  REVIEWER: [
    'Passa a ver as aulas em revisão, sem o nome de quem escreveu.',
    'Nunca revisa uma aula de que participa.',
  ],
  ADMINISTRATOR: [
    'Passa a abrir a Administração: escolas, usuários e aulas removidas.',
    'Pode dar e tirar papéis, também o seu.',
    'Não pode mais escrever, adaptar nem revisar aulas.',
  ],
}

interface RoleStep {
  before: ChosenRole
  after: ChosenRole
}

/** O que a pessoa perde e depois o que ela ganha, e o texto do botão. */
export function describeChange({ before, after }: RoleStep, isOwnAccount: boolean): { effects: string[]; action: string } {
  return {
    effects: [...describeLoss(before, isOwnAccount), ...(after ? GAINS[after] : [])],
    action: after ? `Dar o papel de ${ROLE_NAMES[after]}` : `Tirar o papel de ${nameOf(before)}`,
  }
}

function describeLoss(before: ChosenRole, isOwnAccount: boolean): string[] {
  if (before === 'REVIEWER') return ['Deixa de ver as aulas em revisão.', 'Os pareceres que já deu continuam valendo.']
  if (before === null) return []
  return [
    isOwnAccount ? 'Esta é a sua conta. Você sai da Administração na hora.' : 'Deixa de abrir a Administração.',
    'Passa a poder escrever aulas.',
  ]
}

/** A mudança que dá ou retira o papel de Administrador pede a senha de quem muda, e não tem "Desfazer". */
export function involvesAdministrator({ before, after }: RoleStep): boolean {
  return before === 'ADMINISTRATOR' || after === 'ADMINISTRATOR'
}

/** A mensagem de depois de salvar e de desfazer: diz o papel de agora ou, para quem ficou sem, o que perdeu. */
export function describeSaved({ name, role }: AccountRole, before: ChosenRole): string {
  return role === null
    ? `Pronto. ${name} não tem mais o papel de ${nameOf(before)}. A mudança já vale.`
    : `Pronto. ${name} agora tem o papel de ${ROLE_NAMES[role]}. A mudança já vale.`
}

const nameOf = (role: ChosenRole) => (role ? ROLE_NAMES[role] : '')

export function isAlreadyChanged(failure: unknown): boolean {
  return failure instanceof ApiFailure && failure.status === 409
}

export function isLastAdministrator(failure: unknown): boolean {
  return findFieldError(failure, 'role') === 'LAST_ADMINISTRATOR'
}

/** Por que a API recusou a senha de quem muda. Nada, se a recusa não é da senha. */
export function describePasswordRefusal(failure: unknown): string | undefined {
  const code = findFieldError(failure, 'password')
  if (code === undefined) return undefined
  return code === 'REQUIRED' ? EMPTY_PASSWORD : WRONG_PASSWORD
}

function findFieldError(failure: unknown, field: string): string | undefined {
  if (!(failure instanceof ApiFailure)) return undefined
  return failure.fieldErrors.find((error) => error.field === field)?.code
}

export function describeRoleFailure(failure: unknown): string {
  return failure instanceof ApiFailure && failure.reason === 'offline'
    ? 'Sem internet, não dá para mudar o papel. Tente de novo quando a internet voltar.'
    : 'Não conseguimos falar com a Jandaira. Tente de novo em alguns minutos.'
}
