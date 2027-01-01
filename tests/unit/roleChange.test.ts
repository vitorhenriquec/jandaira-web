import { describe, expect, it } from 'vitest'
import {
  type ChosenRole,
  describeChange,
  describePasswordRefusal,
  describeSaved,
  involvesAdministrator,
  isLastAdministrator,
} from '../../src/accounts/roleChange'
import { ApiFailure } from '../../src/api/client'

const GAIN_REVIEWER = [
  'Passa a ver as aulas em revisão, sem o nome de quem escreveu.',
  'Nunca revisa uma aula de que participa.',
]
const LOSE_REVIEWER = ['Deixa de ver as aulas em revisão.', 'Os pareceres que já deu continuam valendo.']
const GAIN_ADMINISTRATOR = [
  'Passa a abrir a Administração: escolas, usuários e aulas removidas.',
  'Pode dar e tirar papéis, também o seu.',
  'Não pode mais escrever, adaptar nem revisar aulas.',
]
const LOSE_ADMINISTRATOR = ['Deixa de abrir a Administração.', 'Passa a poder escrever aulas.']
const LEAVE_ADMINISTRATION = [
  'Esta é a sua conta. Você sai da Administração na hora.',
  'Passa a poder escrever aulas.',
]

interface Change {
  before: ChosenRole
  after: ChosenRole
  effects: string[]
  action: string
  saved: string
}

const CHANGES: Change[] = [
  {
    before: null,
    after: 'REVIEWER',
    effects: GAIN_REVIEWER,
    action: 'Dar o papel de Revisor',
    saved: 'Pronto. Ana agora tem o papel de Revisor. A mudança já vale.',
  },
  {
    before: 'REVIEWER',
    after: null,
    effects: LOSE_REVIEWER,
    action: 'Tirar o papel de Revisor',
    saved: 'Pronto. Ana não tem mais o papel de Revisor. A mudança já vale.',
  },
  {
    before: null,
    after: 'ADMINISTRATOR',
    effects: GAIN_ADMINISTRATOR,
    action: 'Dar o papel de Administrador',
    saved: 'Pronto. Ana agora tem o papel de Administrador. A mudança já vale.',
  },
  {
    before: 'REVIEWER',
    after: 'ADMINISTRATOR',
    effects: [...LOSE_REVIEWER, ...GAIN_ADMINISTRATOR],
    action: 'Dar o papel de Administrador',
    saved: 'Pronto. Ana agora tem o papel de Administrador. A mudança já vale.',
  },
  {
    before: 'ADMINISTRATOR',
    after: null,
    effects: LOSE_ADMINISTRATOR,
    action: 'Tirar o papel de Administrador',
    saved: 'Pronto. Ana não tem mais o papel de Administrador. A mudança já vale.',
  },
  {
    before: 'ADMINISTRATOR',
    after: 'REVIEWER',
    effects: [...LOSE_ADMINISTRATOR, ...GAIN_REVIEWER],
    action: 'Dar o papel de Revisor',
    saved: 'Pronto. Ana agora tem o papel de Revisor. A mudança já vale.',
  },
]

describe('E01-REQ-25: what the screen says about each change', () => {
  it.each(CHANGES)('from $before to $after', ({ before, after, effects, action, saved }) => {
    const account = {
      id: 'ana',
      name: 'Ana',
      email: 'ana@exemplo.com',
      role: after,
      emailConfirmed: true,
      lastRoleChange: null,
      onlyAdministrator: false,
    }
    expect(describeChange({ before, after }, false)).toEqual({ effects, action })
    expect(describeSaved(account, before)).toBe(saved)
    expect(involvesAdministrator({ before, after })).toBe([before, after].includes('ADMINISTRATOR'))
  })

  it('says that the person leaves the administration when the account is their own', () => {
    expect(describeChange({ before: 'ADMINISTRATOR', after: null }, true).effects).toEqual(LEAVE_ADMINISTRATION)
    expect(describeChange({ before: 'ADMINISTRATOR', after: 'REVIEWER' }, true).effects).toEqual([
      ...LEAVE_ADMINISTRATION,
      ...GAIN_REVIEWER,
    ])
  })
})

describe('why the API refused the change', () => {
  const refusal = (field: string, code: string) => new ApiFailure('refused', [{ field, code }], 0, 422)

  it('tells a missing password from a wrong one', () => {
    expect(describePasswordRefusal(refusal('password', 'REQUIRED'))).toBe('Escreva a sua senha para mudar o papel.')
    expect(describePasswordRefusal(refusal('password', 'WRONG'))).toBe('A senha não está certa. Nada foi mudado.')
    expect(describePasswordRefusal(refusal('role', 'LAST_ADMINISTRATOR'))).toBeUndefined()
    expect(describePasswordRefusal(new TypeError())).toBeUndefined()
  })

  it('recognises the only administrator', () => {
    expect(isLastAdministrator(refusal('role', 'LAST_ADMINISTRATOR'))).toBe(true)
    expect(isLastAdministrator(refusal('password', 'WRONG'))).toBe(false)
    expect(isLastAdministrator(new TypeError())).toBe(false)
  })
})
