import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiFailure, request } from '../../src/api/client'

describe('too many attempts (429)', () => {
  afterEach(() => vi.unstubAllGlobals())

  function answerWith(headers: Record<string, string>, body = '{}') {
    vi.stubGlobal('fetch', async () => new Response(body, { status: 429, headers }))
    return request('/api/v1/session')
  }

  it('tells how many seconds are left', async () => {
    await expect(answerWith({ 'Retry-After': '550' })).rejects.toMatchObject({ reason: 'limited', waitInSeconds: 550 })
  })

  it('tells which limit of the reset code refused the request', async () => {
    await expect(answerWith({ 'Retry-After': '40' }, '{"limit":"MINUTE"}')).rejects.toMatchObject({
      reason: 'limited',
      details: { limit: 'MINUTE' },
    })
  })

  it('tells which limit of the sign-up refused the request', async () => {
    await expect(answerWith({ 'Retry-After': '900' }, '{"limit":"USED_EMAILS"}')).rejects.toMatchObject({
      reason: 'limited',
      waitInSeconds: 900,
      details: { limit: 'USED_EMAILS' },
    })
  })

  it.each(['', 'fora do ar', 'null'])('keeps the wait when the body is "%s", without the limit', async (body) => {
    await expect(answerWith({ 'Retry-After': '550' }, body)).rejects.toMatchObject({
      reason: 'limited',
      waitInSeconds: 550,
      details: { limit: undefined },
    })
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

describe('a refusal (401, 409, 422)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each([401, 409, 422])('keeps the status %i, for the screen that tells them apart', async (status) => {
    const problem = { status, title: 'Recusado', detail: 'Não.', errors: [] }
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(problem), { status }))
    await expect(request('/api/v1/email-confirmation/requests')).rejects.toMatchObject({ reason: 'refused', status })
  })
})

describe('a server failure', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each([403, 500, 503])('keeps the status %i of the answer', async (status) => {
    vi.stubGlobal('fetch', async () => new Response('fora do ar', { status }))
    await expect(request('/api/v1/session')).rejects.toMatchObject({ reason: 'server', status })
  })

  it('has no status without an answer', async () => {
    vi.stubGlobal('navigator', { onLine: true })
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('sem resposta')))
    await expect(request('/api/v1/session')).rejects.toMatchObject({ reason: 'server', status: 0 })
  })
})

describe('a wrong reset code (422)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('tells how many attempts are left', async () => {
    const problem = { status: 422, title: 'Código inválido', detail: 'Confira.', errors: [], remainingAttempts: 3 }
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(problem), { status: 422 }))
    await expect(request('/api/v1/password-reset/code')).rejects.toMatchObject({
      reason: 'refused',
      details: { remainingAttempts: 3 },
    })
  })
})

describe('an answer without a body', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each([202, 204])('%i is null, and not a server failure', async (status) => {
    vi.stubGlobal('fetch', async () => new Response(null, { status }))
    await expect(request('/api/v1/email-confirmation/requests')).resolves.toBeNull()
  })

  it('an incomplete body is a server failure', async () => {
    vi.stubGlobal('navigator', { onLine: true })
    vi.stubGlobal('fetch', async () => new Response('{"accountId":', { status: 200 }))
    await expect(request('/api/v1/session')).rejects.toMatchObject({ reason: 'server' })
  })
})

describe('something that does not exist for this account (404)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is "not-found", a reason of its own, and not a server failure', async () => {
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 404 }))
    await expect(request('/api/v1/accounts')).rejects.toMatchObject({ reason: 'not-found' })
  })
})

describe('a request that is no longer wanted', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is cancelled', async () => {
    vi.stubGlobal('navigator', { onLine: true })
    const giveUp = new AbortController()
    let received: AbortSignal | null | undefined
    vi.stubGlobal('fetch', (_: string, options: RequestInit) => {
      received = options.signal
      return new Promise((_, reject) => received?.addEventListener('abort', () => reject(new Error('cancelado'))))
    })
    const answer = request('/api/v1/accounts', { signal: giveUp.signal })

    giveUp.abort()

    await expect(answer).rejects.toBeInstanceOf(ApiFailure)
    expect(received?.aborted).toBe(true)
  })
})
