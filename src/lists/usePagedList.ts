import { useEffect } from 'react'
import { type ListRules, toListRequest } from './listAddress'
import { lastPageOf } from './pages'
import { useListAddress } from './useListAddress'
import { type LoadList, useListPage } from './useListPage'

/**
 * O único estado de lista do site (AD-35): lê e escreve o endereço, pede a página à API e, se a página pedida passa
 * da última, vai à última sem criar uma entrada no histórico. [rules] e [load] precisam ser os mesmos entre dois
 * desenhos da tela.
 */
export function usePagedList<Item, Sort extends string>(rules: ListRules<Sort>, load: LoadList<Item, Sort>) {
  const { state, correctPage, ...address } = useListAddress(rules)
  const { isLoading, ...list } = useListPage(toListRequest(state, rules), load)
  const lastPage = lastPageOf(list.total, state.size)
  const isBeyondLastPage = !isLoading && !list.failure && state.page > lastPage

  useEffect(() => {
    if (isBeyondLastPage) correctPage(lastPage)
  }, [isBeyondLastPage, lastPage, correctPage])

  return { ...state, ...address, ...list, isLoading: isLoading || isBeyondLastPage }
}
