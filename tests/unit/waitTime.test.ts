import { describe, expect, it } from 'vitest'
import { describeWait } from '../../src/accounts/waitTime'

describe('how long to wait, as the screen writes it', () => {
  it.each([
    [1, '1 minuto'],
    [59, '1 minuto'],
    [60, '1 minuto'],
    [61, '2 minutos'],
    [42 * 60, '42 minutos'],
    [60 * 60, '60 minutos'],
    [60 * 60 + 1, '2 horas'],
    [61 * 60, '2 horas'],
    [5 * 60 * 60, '5 horas'],
    [24 * 60 * 60 - 60, '24 horas'],
  ])('%i seconds: "%s"', (seconds, wait) => {
    expect(describeWait(seconds)).toBe(wait)
  })
})
