/** Um lugar da paginação: o número de uma página ou o salto entre duas que não são vizinhas. */
export type PagePlace = number | 'gap'

export function lastPageOf(total: number, size: number): number {
  return Math.max(1, Math.ceil(total / size))
}

/** A primeira página, a última, a atual e as vizinhas dela. Com uma página só, nenhum número. */
export function pagePlaces(current: number, last: number): PagePlace[] {
  if (last === 1) return []
  const shown = [...new Set([1, current - 1, current, current + 1, last])]
    .filter((page) => page >= 1 && page <= last)
    .sort((one, other) => one - other)
  return shown.flatMap((page, index) => (page - (shown[index - 1] ?? 0) > 1 ? ['gap' as const, page] : [page]))
}

/** Como a lista chama o que mostra, no singular e no plural. */
export interface ItemNames {
  one: string
  many: string
}

/** "45 contas. Mostrando de 21 a 40", ou só "12 contas" quando a lista cabe em uma página. */
export function describeCount(total: number, page: number, size: number, names: ItemNames): string {
  const count = `${format(total)} ${total === 1 ? names.one : names.many}`
  if (total <= size) return count
  const first = (page - 1) * size + 1
  return `${count}. Mostrando de ${format(first)} a ${format(Math.min(first + size - 1, total))}`
}

const format = (value: number) => value.toLocaleString('pt-BR')
