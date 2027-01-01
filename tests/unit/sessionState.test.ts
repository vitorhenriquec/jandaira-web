import { describe, expect, it } from 'vitest'
import type { Session } from '../../src/api/accounts'
import { openState, type SessionState, stateAfterAnswer } from '../../src/accounts/sessionState'

const ana = {
  accountId: '1',
  accountName: 'Ana Souza',
  accountEmail: 'ana@exemplo.com',
  emailConfirmed: false,
  administrator: false,
  reviewer: false,
}
const otherAna = {
  accountId: '2',
  accountName: 'Ana Souza',
  accountEmail: 'outra@exemplo.com',
  emailConfirmed: true,
  administrator: false,
  reviewer: false,
}
/** O que a tela guarda da resposta: tudo, menos o papel de Revisor, que nenhuma tela usa ainda. */
const opened = ({ reviewer: _, ...kept }: Session) => ({ status: 'open', ...kept })
const withoutAccount: SessionState[] = [
  { status: 'loading' },
  { status: 'closed' },
  { status: 'signed-out' },
  { status: 'unavailable' },
]

describe('what a tab shows after the API says who has the account open', () => {
  it('a tab with the same account goes on', () => {
    expect(stateAfterAnswer(openState(ana), ana)).toEqual(opened(ana))
  })

  it('a tab never changes person, even when the names are the same', () => {
    expect(stateAfterAnswer(openState(ana), otherAna)).toEqual({ status: 'signed-out' })
  })

  it('a tab whose session ended without "Sair" is closed, and asks to sign in again', () => {
    expect(stateAfterAnswer(openState(ana), null)).toEqual({ status: 'closed' })
  })

  it.each(withoutAccount)('a tab that is $status follows the answer', (previous) => {
    expect(stateAfterAnswer(previous, ana)).toEqual(opened(ana))
    expect(stateAfterAnswer(previous, null)).toEqual({ status: 'closed' })
  })

  it('a failure only matters to a tab that knows nothing yet', () => {
    expect(stateAfterAnswer({ status: 'loading' }, 'unavailable')).toEqual({ status: 'unavailable' })
    for (const previous of [openState(ana), ...withoutAccount.slice(1)]) {
      expect(stateAfterAnswer(previous, 'unavailable')).toBe(previous)
    }
  })

  it('a failure makes a tab forget an account that another tab put in doubt', () => {
    expect(stateAfterAnswer(openState(ana), 'unavailable', true)).toEqual({ status: 'unavailable' })
    expect(stateAfterAnswer(openState(ana), ana, true)).toEqual(opened(ana))
  })
})

describe('the open state', () => {
  it('keeps the e-mail of the account and whether it is confirmed', () => {
    expect(openState(ana)).toEqual({
      status: 'open',
      accountId: '1',
      accountName: 'Ana Souza',
      accountEmail: 'ana@exemplo.com',
      emailConfirmed: false,
      administrator: false,
    })
  })

  it('keeps whether the account is an administrator', () => {
    expect(openState({ ...ana, administrator: true })).toMatchObject({ status: 'open', administrator: true })
  })

  it('learns that the same account became an administrator, without signing in again', () => {
    const administrator = { ...ana, administrator: true }
    expect(stateAfterAnswer(openState(ana), administrator)).toEqual(opened(administrator))
  })

  it('learns that the same account confirmed the e-mail, in this or in another device', () => {
    const confirmed = { ...ana, emailConfirmed: true }
    expect(stateAfterAnswer(openState(ana), confirmed)).toEqual(opened(confirmed))
  })
})
