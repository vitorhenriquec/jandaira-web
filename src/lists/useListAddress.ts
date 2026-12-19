import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { type ListRules, type ListState, readListState, writeListState } from './listAddress'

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

  const write = useCallback(
    (change: Partial<ListState>, replace = false) => {
      const next = { ...latest.current, ...change }
      const nextAddress = writeListState(next, rules)
      if (nextAddress === writeListState(latest.current, rules)) return
      latest.current = next
      // Sem rolar para o alto: quem mudou um controle continua nele.
      void navigate({ search: nextAddress }, { replace, preventScrollReset: true })
    },
    [navigate, rules],
  )

  const { typed, setTyped, type, stopWaiting } = useTypedSearch(state.search, write)

  /** Muda a busca, o filtro, a ordem ou os itens por página, e a lista volta à página 1. */
  const change = useCallback(
    (asked: ListChange) => {
      stopWaiting()
      const search = asked.search ?? typed.trim()
      if (asked.search !== undefined) setTyped(asked.search)
      write({ ...asked, search, page: 1 })
    },
    [stopWaiting, typed, setTyped, write],
  )
  const goToPage = useCallback((page: number) => write({ page }), [write])
  const correctPage = useCallback((page: number) => write({ page }, true), [write])

  return { state, typed, type, change, goToPage, correctPage }
}

/** O campo muda a cada letra; o endereço, só depois da pausa, e sem criar uma entrada no histórico por letra. */
function useTypedSearch(search: string, write: (change: Partial<ListState>, replace: boolean) => void) {
  const [typed, setTyped] = useState(search)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const lastWritten = useRef(search)
  const stopWaiting = useCallback(() => clearTimeout(timer.current), [])

  // O endereço mudou por outro caminho, como voltar: o campo o acompanha. O que a própria digitação escreveu não
  // volta ao campo, que já pode ter mais letras.
  useEffect(() => {
    if (search === lastWritten.current) return
    lastWritten.current = search
    stopWaiting()
    setTyped(search)
  }, [search, stopWaiting])
  useEffect(() => stopWaiting, [stopWaiting])

  function type(text: string) {
    setTyped(text)
    stopWaiting()
    timer.current = setTimeout(() => {
      lastWritten.current = text.trim()
      write({ search: text.trim(), page: 1 }, true)
    }, TYPING_PAUSE_IN_MS)
  }

  return { typed, setTyped, type, stopWaiting }
}
