// @vitest-environment jsdom
import axe from 'axe-core'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Pagination } from '../../src/components/Pagination'

let container: HTMLElement
let root: Root
const onPageChange = vi.fn()
const onSizeChange = vi.fn()

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.body.appendChild(document.createElement('main'))
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

function show(page: number, total: number, size = 20) {
  act(() => root.render(<Pagination {...{ page, total, size, onPageChange, onSizeChange }} />))
}

const buttons = () => [...container.querySelectorAll('button')]
const button = (name: string) => buttons().find((one) => (one.getAttribute('aria-label') ?? one.textContent) === name)
const places = () => [...container.querySelectorAll('li')].map((item) => item.textContent)

async function expectNoViolation() {
  // Sem desenhar a página, o jsdom não sabe medir contraste; os testes no navegador medem.
  const { violations } = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })
  expect(violations.map(({ id }) => id)).toEqual([])
}

describe('the pagination of every list', () => {
  it('shows the first page, the last, the current and its neighbours, with "…" in the jumps', async () => {
    show(7, 14 * 20)

    expect(places()).toEqual(['Anterior', '1', '…', '6', '7', '8', '…', '14', 'Próxima'])
    expect(button('Página 7, página atual')?.getAttribute('aria-current')).toBe('page')
    expect(button('Página 8')?.hasAttribute('aria-current')).toBe(false)
    expect(container.querySelectorAll('nav[aria-label="Paginação"]')).toHaveLength(1)
    await expectNoViolation()
  })

  it('with a single page, shows the arrows off and no number', async () => {
    show(1, 12)

    expect(places()).toEqual(['Anterior', 'Próxima'])
    expect(buttons().map((one) => one.disabled)).toEqual([true, true])
    await expectNoViolation()
  })

  it('does not appear in an empty list', () => {
    show(1, 0)
    expect(container.innerHTML).toBe('')
  })

  it('turns off "Anterior" on the first page and "Próxima" on the last', () => {
    show(1, 45)
    expect([button('Anterior')?.disabled, button('Próxima')?.disabled]).toEqual([true, false])
    show(3, 45)
    expect([button('Anterior')?.disabled, button('Próxima')?.disabled]).toEqual([false, true])
  })

  it('asks for the page of each button', () => {
    show(2, 45)
    for (const name of ['Anterior', 'Próxima', 'Página 3']) act(() => button(name)?.click())
    expect(onPageChange.mock.calls).toEqual([[1], [3], [3]])
  })

  it('offers only 10, 20, 50 and 100 items a page', () => {
    show(1, 45)
    const field = container.querySelector('select')
    expect(field?.labels?.[0]?.textContent).toBe('Itens por página')
    expect([...(field?.options ?? [])].map(({ value }) => value)).toEqual(['10', '20', '50', '100'])
    expect(field?.value).toBe('20')

    act(() => {
      if (!field) return
      field.value = '50'
      field.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(onSizeChange).toHaveBeenCalledWith(50)
  })
})
