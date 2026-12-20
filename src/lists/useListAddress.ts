import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { type ListRules, type ListState, normalizeSearch, readListState, writeListState } from './listAddress'

// Uma pausa na digitação: antes dela, cada letra viraria um pedido à API e um anúncio do leitor de tela.
const TYPING_PAUSE_IN_MS = 500

export type ListChange = Partial<Omit<ListState, 'page'>>

/** O estado da lista mora no endereço: voltar volta, e o link abre a mesma lista para outra pessoa (AD-35). */
export function useListAddress(rules: ListRules) {
  const address = useLocation().search
  const navigate = useNavigate()
  const state = useMemo(() => readListState(address, rules), [address, rules])
  // Dois toques rápidos chegam antes de a tela mudar, e o segundo parte do que o primeiro pediu.
  const latest = useRef(state)
  useEffect(() => {
    latest.current = state
  }, [state])

  // O endereço que a própria tela trocou, sem uma ação nova da pessoa: ele não mexe no campo de busca.
  const ownAddress = useRef<string>(undefined)

  const write = useCallback(
    (change: Partial<ListState>, replace = false) => {
      const next = { ...latest.current, ...change }
      const nextAddress = writeListState(next, rules)
      if (nextAddress === writeListState(latest.current, rules)) return
      latest.current = next
      ownAddress.current = replace ? nextAddress : undefined
      // Sem rolar para o alto: quem mudou um controle continua nele.
      void navigate({ search: nextAddress }, { replace, preventScrollReset: true })
    },
    [navigate, rules],
  )

  const { typed, setTyped, type, stopWaiting } = useTypedSearch(state.search, write)

  // O endereço mudou por outro caminho, como voltar: a busca que esperava a pausa não vale mais, e o campo acompanha
  // o endereço. O que a digitação escreveu não volta ao campo, que já pode ter mais letras.
  useEffect(() => {
    const isOwn = address === ownAddress.current
    ownAddress.current = undefined
    if (isOwn) return
    stopWaiting()
    setTyped(state.search)
  }, [address, state.search, stopWaiting, setTyped])

  /** Muda a busca, o filtro, a ordem ou os itens por página, e a lista volta à página 1. */
  const change = useCallback(
    (asked: ListChange) => {
      stopWaiting()
      const search = asked.search ?? normalizeSearch(typed)
      if (asked.search !== undefined) setTyped(asked.search)
      write({ ...asked, search, page: 1 })
    },
    [stopWaiting, typed, setTyped, write],
  )
  /** Vale a última ação: o que foi digitado e ainda esperava a pausa é esquecido. */
  const goToPage = useCallback(
    (page: number) => {
      stopWaiting()
      setTyped(latest.current.search)
      write({ page })
    },
    [stopWaiting, setTyped, write],
  )
  const correctPage = useCallback((page: number) => write({ page }, true), [write])

  // Quem sai da lista antes de a pausa acabar volta a ela com o que digitou.
  const search = normalizeSearch(typed)
  const addressAfterTyping = writeListState(search === state.search ? state : { ...state, search, page: 1 }, rules)

  return { state, typed, type, change, goToPage, correctPage, addressAfterTyping }
}

/** O campo muda a cada letra; o endereço, só depois da pausa, e sem criar uma entrada no histórico por letra. */
function useTypedSearch(search: string, write: (change: Partial<ListState>, replace: boolean) => void) {
  const [typed, setTyped] = useState(search)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const stopWaiting = useCallback(() => clearTimeout(timer.current), [])

  useEffect(() => stopWaiting, [stopWaiting])

  function type(text: string) {
    setTyped(text)
    stopWaiting()
    timer.current = setTimeout(
      () => write({ search: normalizeSearch(text), page: 1 }, true),
      TYPING_PAUSE_IN_MS,
    )
  }

  return { typed, setTyped, type, stopWaiting }
}
