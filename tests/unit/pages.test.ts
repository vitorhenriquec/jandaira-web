import { describe, expect, it } from 'vitest'
import { describeCount, lastPageOf, pagePlaces } from '../../src/lists/pages'

describe('the numbers of the pagination', () => {
  it.each([
    { current: 1, last: 1, places: [] },
    { current: 2, last: 3, places: [1, 2, 3] },
    { current: 1, last: 14, places: [1, 2, 'gap', 14] },
    { current: 7, last: 14, places: [1, 'gap', 6, 7, 8, 'gap', 14] },
    { current: 14, last: 14, places: [1, 'gap', 13, 14] },
  ])('page $current of $last', ({ current, last, places }) => {
    expect(pagePlaces(current, last)).toEqual(places)
  })

  it.each([
    [0, 1],
    [20, 1],
    [21, 2],
    [45, 3],
  ])('%i items, 20 a page, make %i pages', (total, pages) => {
    expect(lastPageOf(total, 20)).toBe(pages)
  })
})

describe('the count of a list', () => {
  const names = { one: 'livro', many: 'livros' }

  it.each([
    { total: 45, page: 2, text: '45 livros. Mostrando de 21 a 40' },
    { total: 45, page: 3, text: '45 livros. Mostrando de 41 a 45' },
    { total: 20, page: 1, text: '20 livros' },
    { total: 1, page: 1, text: '1 livro' },
    { total: 1234, page: 60, text: '1.234 livros. Mostrando de 1.181 a 1.200' },
  ])('says "$text"', ({ total, page, text }) => {
    expect(describeCount(total, page, 20, names)).toBe(text)
  })
})
