import { afterEach, describe, expect, it, vi } from 'vitest'
import { request } from '../../src/api/client'

describe('too many attempts (429)', () => {
  afterEach(() => vi.unstubAllGlobals())

  function answerWith(headers: Record<string, string>) {
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 429, headers }))
    return request('/api/v1/session')
  }

  it('tells how many seconds are left', async () => {
    await expect(answerWith({ 'Retry-After': '550' })).rejects.toMatchObject({ reason: 'limited', waitInSeconds: 550 })
  })

  it.each([undefined, '', '0', '-5', '1.5', 'Mon, 14 Dec 2026 12:00:00 GMT'])(
    'is a server failure when Retry-After is "%s"',
    async (value) => {
      const answer = answerWith(value === undefined ? {} : { 'Retry-After': value })
      await expect(answer).rejects.toMatchObject({ reason: 'server' })
    },
  )
})
