import { useEffect, useState } from 'react'
import { ApiFailure } from '../api/client'
import type { ListRequest } from './listAddress'

export interface ListPage<Item> {
  items: Item[]
  total: number
}

export type LoadList<Item, Sort extends string> = (
  request: ListRequest<Sort>,
  signal: AbortSignal,
) => Promise<ListPage<Item>>

interface Answer<Item> {
  question: string
  filter: string
  items: Item[]
  total: number
  failure?: ApiFailure
}

/**
 * Pede a página à API e cancela o pedido anterior: vale sempre o último, mesmo que outro responda depois dele.
 * [load] precisa ser a mesma função entre dois desenhos da tela.
 */
export function useListPage<Item, Sort extends string>(request: ListRequest<Sort>, load: LoadList<Item, Sort>) {
  const [attempt, setAttempt] = useState(0)
  const [answer, setAnswer] = useState<Answer<Item>>()
  const question = JSON.stringify([request, attempt])

  useEffect(() => {
    const controller = new AbortController()
    const [asked] = JSON.parse(question) as [ListRequest<Sort>]
    const { filter } = asked
    load(asked, controller.signal).then(
      (page) => {
        if (!controller.signal.aborted) setAnswer({ question, filter, ...page })
      },
      (failure: unknown) => {
        if (!(failure instanceof ApiFailure)) throw failure
        if (controller.signal.aborted) return
        // Uma falha não tira a paginação da tela: o foco pode estar nela.
        setAnswer((last) => ({ question, filter, items: [], total: last?.filter === filter ? last.total : 0, failure }))
      },
    )
    return () => controller.abort()
  }, [question, load])

  const isLoading = answer?.question !== question
  // Enquanto a próxima não chega, a página anterior continua na tela, a não ser que seja de outro filtro.
  const shown = answer?.filter === request.filter ? answer : undefined
  return {
    isLoading,
    items: shown?.items ?? [],
    total: shown?.total ?? 0,
    failure: isLoading ? undefined : answer.failure,
    tryAgain: () => setAttempt((count) => count + 1),
  }
}
