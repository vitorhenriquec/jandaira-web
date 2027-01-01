/** Os únicos tamanhos de página de qualquer lista do site (AD-35). */
export const PAGE_SIZES = [10, 20, 50, 100]
const DEFAULT_SIZE = 20

/** O mesmo limite da API. */
export const MAXIMUM_SEARCH_LENGTH = 254

// Uma página maior que qualquer lista: a API ainda a entende, e a tela vai à última de verdade.
const HIGHEST_PAGE = 1_000_000

/** O que o endereço de uma lista aceita. Cada tela diz as ordens e o filtro dela, com nomes em português. */
export interface ListRules<Sort extends string = string> {
  /** O nome no endereço e o valor da API. A primeira é a ordem em que a lista abre. */
  orders: Record<string, Sort>
  /** O nome do filtro no endereço e os valores dele. Sem filtro escolhido, o valor é vazio. */
  filter?: { name: string; values: string[] }
}

export interface ListState {
  /** A partir de 1, como a pessoa conta. */
  page: number
  size: number
  order: string
  filter: string
  search: string
}

/** O que a lista pede à API, que conta as páginas a partir de 0. */
export interface ListRequest<Sort extends string = string> {
  page: number
  size: number
  sort: Sort
  filter: string
  search: string
}

/** Lê o estado da lista do endereço. Um valor não previsto vale o padrão, sem erro. */
export function readListState(address: string, rules: ListRules): ListState {
  const parameters = new URLSearchParams(address)
  const read = (name: string) => parameters.get(name) ?? ''
  return {
    page: readPage(read('pagina')),
    size: PAGE_SIZES.find((size) => `${size}` === read('itens')) ?? DEFAULT_SIZE,
    order: Object.hasOwn(rules.orders, read('ordem')) ? read('ordem') : defaultOrderOf(rules),
    filter: rules.filter?.values.find((value) => value === read(rules.filter?.name ?? '')) ?? '',
    search: readSearch(read('busca')),
  }
}

/** Escreve o endereço da lista, só com o que difere do padrão. Vazio quando nada difere. */
export function writeListState(state: ListState, rules: ListRules): string {
  const parameters = new URLSearchParams()
  if (state.search) parameters.set('busca', state.search)
  if (state.filter && rules.filter) parameters.set(rules.filter.name, state.filter)
  if (state.order !== defaultOrderOf(rules)) parameters.set('ordem', state.order)
  if (state.size !== DEFAULT_SIZE) parameters.set('itens', `${state.size}`)
  if (state.page !== 1) parameters.set('pagina', `${state.page}`)
  const text = parameters.toString()
  return text && `?${text}`
}

export function toListRequest<Sort extends string>(state: ListState, rules: ListRules<Sort>): ListRequest<Sort> {
  const { page, size, order, filter, search } = state
  return { page: page - 1, size, sort: rules.orders[order] as Sort, filter, search }
}

function defaultOrderOf(rules: ListRules): string {
  return Object.keys(rules.orders)[0] ?? ''
}

function readPage(text: string): number {
  return /^[1-9]\d*$/.test(text) ? Math.min(Number(text), HIGHEST_PAGE) : 1
}

/** Como a API separa as palavras: qualquer espaço, até a tabulação de duas células coladas, vale um espaço só. */
export function normalizeSearch(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/** A API recusa um texto longo demais ou com um caractere de controle que não seja espaço. */
function readSearch(text: string): string {
  const search = normalizeSearch(text)
  return search.length > MAXIMUM_SEARCH_LENGTH || /\p{Cc}/u.test(search) ? '' : search
}
