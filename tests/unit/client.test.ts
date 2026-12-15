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

describe('a link that is no longer valid (410)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is "gone", a reason of its own, and not a server failure', async () => {
    const problem = { status: 410, title: 'Este link não vale mais', detail: 'Entre.', errors: [] }
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(problem), { status: 410 }))
    await expect(request('/api/v1/email-confirmation')).rejects.toMatchObject({ reason: 'gone' })
  })

  it('is "gone" even without a body', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 410 }))
    await expect(request('/api/v1/email-confirmation')).rejects.toMatchObject({ reason: 'gone' })
  })
})
