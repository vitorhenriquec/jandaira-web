// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isOpenPageMarkValid, removeOpenPageMark, saveOpenPageMark } from '../../src/accounts/openPageMark'

const NOW = new Date('2026-12-30T12:00:00Z').getTime()
const MINUTE = 60_000

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  localStorage.clear()
})
afterEach(() => vi.useRealTimers())

describe('the mark of an open page', () => {
  it('keeps only the time', () => {
    saveOpenPageMark()
    expect({ ...localStorage }).toEqual({ 'jandaira-open-page': `${NOW}` })
  })

  it.each([-10, -9, 0, 9, 10])('is valid when the clock moves %i minutes', (minutes) => {
    saveOpenPageMark()
    vi.setSystemTime(NOW + minutes * MINUTE)
    expect(isOpenPageMarkValid()).toBe(true)
  })

  it.each([-11, 11])('is not valid when the clock moves %i minutes', (minutes) => {
    saveOpenPageMark()
    vi.setSystemTime(NOW + minutes * MINUTE)
    expect(isOpenPageMarkValid()).toBe(false)
  })

  it('is not valid when it is missing or was removed', () => {
    expect(isOpenPageMarkValid()).toBe(false)
    saveOpenPageMark()
    removeOpenPageMark()
    expect(isOpenPageMarkValid()).toBe(false)
    expect(localStorage).toHaveLength(0)
  })

  it.each(['', 'ontem', '{}'])('is not valid when it is unreadable: "%s"', (text) => {
    localStorage.setItem('jandaira-open-page', text)
    expect(isOpenPageMarkValid()).toBe(false)
  })
})
