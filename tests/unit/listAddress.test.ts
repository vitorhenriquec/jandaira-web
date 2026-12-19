import { describe, expect, it } from 'vitest'
import { type ListRules, type ListState, readListState, toListRequest, writeListState } from '../../src/lists/listAddress'

const RULES: ListRules = {
  orders: { 'nome-az': 'NAME_ASC', 'nome-za': 'NAME_DESC' },
  filter: { name: 'cor', values: ['azul', 'verde'] },
}
const DEFAULT: ListState = { page: 1, size: 20, order: 'nome-az', filter: '', search: '' }

describe('the state of a list in the address', () => {
  it('is the default when the address says nothing', () => {
    expect(readListState('', RULES)).toEqual(DEFAULT)
  })

  it('reads the page, the size, the order, the filter and the search', () => {
    expect(readListState('?pagina=2&itens=50&ordem=nome-za&cor=verde&busca=%C3%89lisa+Nunes', RULES)).toEqual({
      page: 2,
      size: 50,
      order: 'nome-za',
      filter: 'verde',
      search: 'Élisa Nunes',
    })
  })

  it.each([
    '?pagina=abc&itens=7&ordem=xyz&cor=roxo',
    '?pagina=0&itens=0',
    '?pagina=-1&itens=-10',
    '?pagina=1.5&itens=020',
    '?pagina=&itens=&ordem=&cor=&busca=',
    '?ordem=toString&cor=NAME_ASC',
    '?busca=++',
    '?busca=%00',
    `?busca=${'a'.repeat(255)}`,
  ])('uses the default in place of a value that is not foreseen: %s', (address) => {
    expect(readListState(address, RULES)).toEqual(DEFAULT)
  })

  it.each(['?busca=%09ana%09souza', '?busca=ana%0D%0A+souza+', '?busca=ana%C2%A0souza'])(
    'reads any white space of the search as a single space: %s',
    (address) => {
      expect(readListState(address, RULES).search).toBe('ana souza')
    },
  )

  it('keeps a page that no list has, for the screen to go to the last one', () => {
    expect(readListState('?pagina=99', RULES).page).toBe(99)
    expect(readListState(`?pagina=${'9'.repeat(40)}`, RULES).page).toBe(1_000_000)
  })

  it('ignores the filter in a list without one', () => {
    expect(readListState('?cor=azul', { orders: RULES.orders }).filter).toBe('')
  })

  it('writes only what differs from the default', () => {
    expect(writeListState(DEFAULT, RULES)).toBe('')
    expect(writeListState({ ...DEFAULT, page: 2 }, RULES)).toBe('?pagina=2')
  })

  it('reads back what it wrote', () => {
    const state = { page: 3, size: 100, order: 'nome-za', filter: 'azul', search: 'a&b=% _ç' }
    expect(readListState(writeListState(state, RULES), RULES)).toEqual(state)
  })
})

it('the API counts the pages from 0 and receives its own names for the order', () => {
  expect(toListRequest({ ...DEFAULT, page: 3, order: 'nome-za' }, RULES)).toEqual({
    page: 2,
    size: 20,
    sort: 'NAME_DESC',
    filter: '',
    search: '',
  })
})
