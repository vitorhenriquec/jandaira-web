import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { closeSession, readSession, type Session } from '../api/accounts'
import { ApiFailure } from '../api/client'
import { pagePresence } from './pagePresence'
import { openState, type SessionAnswer, type SessionState, stateAfterAnswer } from './sessionState'
import { useFrozenPage } from './useFrozenPage'
import { tellOtherTabs, useOtherTabs } from './useOtherTabs'

interface SessionControl {
  session: SessionState
  /** Muda cada vez que a página esquece a conta. O que a pessoa digitou precisa sumir junto. */
  forgetCount: number
  /** Abre a conta com o pedido à API, do cadastro ou de "Entrar", e avisa as outras abas. */
  enterAccount: (openAccount: () => Promise<Session>, isFormOnScreen: () => boolean) => Promise<void>
  refreshSession: () => Promise<void>
  /** Tenta de novo encerrar a sessão vencida. Sem sessão por encerrar, não faz nada. */
  retryClosingExpiredSession: () => Promise<void>
  /** A conta pode ter fechado para todos os aparelhos, como na troca da senha: todas as abas conferem. */
  checkSessionInAllTabs: () => Promise<void>
  /** A API confirmou que esta conta tirou o próprio papel de Administrador: vale na tela sem outro pedido. */
  loseAdministration: (accountId: string) => void
  /** Só termina bem quando a API confirma a saída. */
  signOut: () => Promise<void>
  /** Leva o e-mail de "Criar conta" a "Entrar". No endereço ou no histórico, ele ficaria no aparelho. */
  rememberEmail: (email: string) => void
  readRememberedEmail: () => string
}

const SessionContext = createContext<SessionControl | null>(null)

/** Guarda só na memória quem está com a conta aberta; ao armazenamento do navegador vai só a marca, com a hora. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>({ status: 'loading' })
  const [forgetCount, setForgetCount] = useState(0)
  // A resposta da API e o aviso de outra aba chegam entre dois desenhos da tela e precisam do valor de agora.
  const latestSession = useRef(session)
  const latestChange = useRef(0)
  // Outra aba avisou que a conta pode ter mudado, e a API ainda não respondeu se mudou.
  const isInDoubt = useRef(false)
  // Esta aba tentou "Sair", e a API ainda não disse se a conta fechou: a resposta pode ter se perdido.
  const hasTriedToSignOut = useRef(false)
  const rememberedEmail = useRef('')

  /** Toda mudança passa por aqui e descarta as respostas que ainda vão chegar. */
  const change = useCallback((next: SessionState) => {
    latestChange.current++
    latestSession.current = next
    isInDoubt.current = false
    setSession(next)
  }, [])

  /** Tira da memória tudo o que é da pessoa. */
  const forgetAccount = useCallback(
    (status: 'signed-out' | 'closed' | 'loading') => {
      change({ status })
      hasTriedToSignOut.current = false
      rememberedEmail.current = ''
      setForgetCount((count) => count + 1)
    },
    [change],
  )

  /** A conta desta aba não é mais a que está aberta no navegador: a aba a esquece e avisa as outras. */
  const forgetLostAccount = useCallback(
    (status: 'signed-out' | 'closed') => {
      // A resposta da saída pode ter se perdido: quem tentou sair e descobre depois que a conta fechou, saiu.
      const wasSignOut = status === 'closed' && hasTriedToSignOut.current
      forgetAccount(wasSignOut ? 'signed-out' : status)
      if (wasSignOut) return tellOtherTabs('signed-out')
      // Se há outra conta aberta, elas só conferem, para não fechar a aba de quem entrou.
      tellOtherTabs(status === 'closed' ? 'session-ended' : 'check-session')
    },
    [forgetAccount],
  )

  const refreshSession = useCallback(async () => {
    const thisChange = ++latestChange.current
    const canAsk = await pagePresence.check()
    if (thisChange !== latestChange.current) return
    const hadTriedToSignOut = hasTriedToSignOut.current
    // Com a sessão vencida por encerrar, a página age como sem conta e não pede nada.
    const answer = canAsk ? await askSession() : null
    // Uma resposta atrasada não pode desfazer o que aconteceu depois dela.
    if (thisChange !== latestChange.current) return
    const next = stateAfterAnswer(latestSession.current, answer, isInDoubt.current)
    const isLost = next.status === 'signed-out' || next.status === 'closed'
    if (isLost && latestSession.current.status === 'open') return forgetLostAccount(next.status)
    // A conta continua aberta depois da tentativa de "Sair": se ela fechar mais tarde, foi por outro motivo.
    if (hadTriedToSignOut && answer !== 'unavailable') hasTriedToSignOut.current = false
    change(next)
  }, [change, forgetLostAccount])

  useOtherTabs(
    useCallback(
      (message) => {
        if (message === 'signed-out') return forgetAccount('signed-out')
        // Sem conta aberta, não há o que fechar, e quem está escrevendo em um formulário continua.
        const { status } = latestSession.current
        if (status !== 'open' && status !== 'loading') return
        if (message === 'session-ended') {
          // Quem tentou sair saiu, mesmo que outra aba descubra antes, e conta isso às outras.
          return hasTriedToSignOut.current ? forgetLostAccount('closed') : forgetAccount('closed')
        }
        isInDoubt.current = true
        void refreshSession()
      },
      [forgetAccount, forgetLostAccount, refreshSession],
    ),
  )

  const retryClosingExpiredSession = useCallback(async () => {
    if (!pagePresence.isCounted()) await refreshSession()
  }, [refreshSession])

  const checkSessionInAllTabs = useCallback(async () => {
    tellOtherTabs('check-session')
    await refreshSession()
  }, [refreshSession])

  const enterAccount = useCallback(
    async (openAccount: () => Promise<Session>, isFormOnScreen: () => boolean) => {
      const opened = await pagePresence.enter(openAccount)
      // A pessoa saiu da página antes de o pedido ser feito.
      if (!opened) return
      tellOtherTabs('check-session')
      // Se o formulário sumiu durante o envio, a pessoa pode já ter saído em outra aba: só a API sabe.
      if (isFormOnScreen()) change(openState(opened))
      else await refreshSession()
    },
    [change, refreshSession],
  )

  const signOut = useCallback(async () => {
    hasTriedToSignOut.current = true
    try {
      await closeSession()
    } catch (error) {
      // Uma leitura feita durante a tentativa pode ter dito que a conta continuava aberta.
      hasTriedToSignOut.current = true
      throw error
    }
    tellOtherTabs('signed-out')
    forgetAccount('signed-out')
  }, [forgetAccount])

  const loseAdministration = useCallback(
    (accountId: string) => {
      const latest = latestSession.current
      // A pessoa pode já ter saído, e outra ter entrado.
      if (latest.status === 'open' && latest.accountId === accountId) change({ ...latest, administrator: false })
    },
    [change],
  )

  const rememberEmail = useCallback((email: string) => {
    rememberedEmail.current = email
  }, [])
  const readRememberedEmail = useCallback(() => rememberedEmail.current, [])

  // Sem flushSync, a página seria congelada ainda com o nome da pessoa.
  const forgetBeforeFreezing = useCallback(() => {
    flushSync(() => forgetAccount('loading'))
    pagePresence.leave()
  }, [forgetAccount])
  useFrozenPage(forgetBeforeFreezing, refreshSession)

  const control = useMemo(
    () => ({
      session,
      forgetCount,
      enterAccount,
      refreshSession,
      retryClosingExpiredSession,
      checkSessionInAllTabs,
      loseAdministration,
      signOut,
      rememberEmail,
      readRememberedEmail,
    }),
    [
      session,
      forgetCount,
      enterAccount,
      refreshSession,
      retryClosingExpiredSession,
      checkSessionInAllTabs,
      loseAdministration,
      signOut,
      rememberEmail,
      readRememberedEmail,
    ],
  )
  return <SessionContext value={control}>{children}</SessionContext>
}

export function useSession(): SessionControl {
  const control = useContext(SessionContext)
  if (!control) throw new Error('useSession precisa estar dentro de SessionProvider')
  return control
}

async function askSession(): Promise<SessionAnswer> {
  try {
    return await readSession()
  } catch (error) {
    if (!(error instanceof ApiFailure)) throw error
    return 'unavailable'
  }
}
