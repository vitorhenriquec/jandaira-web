// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { hasPendingSignOut, removePendingSignOut, savePendingSignOut } from '../../src/accounts/pendingSignOut'

beforeEach(() => localStorage.clear())

describe('the mark of a pending sign-out', () => {
  it('is a fixed value, without a time', () => {
    savePendingSignOut()
    expect({ ...localStorage }).toEqual({ 'jandaira-pending-sign-out': 'yes' })
  })

  it('exists until it is removed', () => {
    expect(hasPendingSignOut()).toBe(false)
    savePendingSignOut()
    expect(hasPendingSignOut()).toBe(true)
    removePendingSignOut()
    expect(hasPendingSignOut()).toBe(false)
    expect(localStorage).toHaveLength(0)
  })
})
