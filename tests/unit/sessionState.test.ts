import { describe, expect, it } from 'vitest'
import { openState, type SessionState, stateAfterAnswer } from '../../src/accounts/sessionState'

const ana = { accountId: '1', accountName: 'Ana Souza' }
const otherAna = { accountId: '2', accountName: 'Ana Souza' }
const withoutAccount: SessionState[] = [
  { status: 'loading' },
  { status: 'closed' },
  { status: 'signed-out' },
  { status: 'unavailable' },
]

describe('what a tab shows after the API says who has the account open', () => {
  it('a tab with the same account goes on', () => {
    expect(stateAfterAnswer(openState(ana), ana)).toEqual({ status: 'open', ...ana })
  })

  it('a tab never changes person, even when the names are the same', () => {
    expect(stateAfterAnswer(openState(ana), otherAna)).toEqual({ status: 'signed-out' })
  })

  it('a tab whose account closed is signed out', () => {
    expect(stateAfterAnswer(openState(ana), null)).toEqual({ status: 'signed-out' })
  })

  it.each(withoutAccount)('a tab that is $status follows the answer', (previous) => {
    expect(stateAfterAnswer(previous, ana)).toEqual({ status: 'open', ...ana })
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
    expect(stateAfterAnswer(openState(ana), ana, true)).toEqual({ status: 'open', ...ana })
  })
})
