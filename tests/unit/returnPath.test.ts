import { describe, expect, it } from 'vitest'
import { readReturnPath, signInPath } from '../../src/accounts/returnPath'

const ORIGIN = 'https://jandaira.localhost'
const read = (path: string) => readReturnPath(new URL(path, ORIGIN).search, ORIGIN)
const readText = (text: string) => read(`/entrar?voltar=${encodeURIComponent(text)}`)

describe('the page asked for before signing in', () => {
  it.each([
    { pathname: '/minhas-aulas', search: '', hash: '' },
    { pathname: '/minhas-aulas', search: '?x=1&y=a%20b', hash: '#fim' },
  ])('comes back whole: $pathname$search$hash', (address) => {
    expect(read(signInPath(address))).toBe(address.pathname + address.search + address.hash)
  })

  it.each([
    'https://outro.exemplo/minhas-aulas',
    '//outro.exemplo',
    '/\\outro.exemplo',
    '\\\\outro.exemplo',
    '/.//outro.exemplo',
    '/x/..//outro.exemplo',
    '/\t/outro.exemplo',
    'javascript:alert(1)',
    'minhas-aulas',
    '//[',
    '',
  ])('ignores "%s"', (text) => {
    expect(readText(text)).toBeUndefined()
  })

  it('is nothing when nobody asked for a page', () => {
    expect(read('/entrar')).toBeUndefined()
  })
})
