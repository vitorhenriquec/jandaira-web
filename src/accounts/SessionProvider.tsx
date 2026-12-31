import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { readSession, type Session } from '../api/accounts'
import { ApiFailure } from '../api/client'
import { pagePresence } from './pagePresence'
import { hasPendingSignOut } from './pendingSignOut'
import { openState, type SessionAnswer, type SessionState, stateAfterAnswer } from './sessionState'
import { useFrozenPage } from './useFrozenPage'
import { tellOtherTabs, useOtherTabs } from './useOtherTabs'
import { usePendingSignOutRetry } from './usePendingSignOutRetry'

interface SessionControl {
  session: SessionState
  /** Muda cada vez que a página esquece a conta. O que a pessoa digitou precisa sumir junto. */
  forgetCount: number
  /** Abre a conta com o pedido à API, do cadastro ou de "Entrar", e avisa as outras abas. */
  enterAccount: (openAccount: () => Promise<Session>, isFormOnScreen: () => boolean) => Promise<void>
  refreshSession: () => Promise<void>
  /** Tenta de novo encerrar a sessão vencida ou a da saída pendente. Sem sessão por encerrar, não faz nada. */
  retryClosingSession: () => Promise<void>
  /** A conta pode ter fechado para todos os aparelhos, como na troca da senha: todas as abas conferem. */
  checkSessionInAllTabs: () => Promise<void>
  /** A API confirmou que esta conta tirou o próprio papel de Administrador: vale na tela sem outro pedido. */
  loseAdministration: (accountId: string) => void
  /**
   * Fecha a conta, com ou sem a confirmação da API. Só falha se a API recusa o pedido, e a conta continua aberta. Devolve
   * se a aba ainda esperava por isso: ela pode ter descoberto antes que a conta fechou.
   */
  signOut: () => Promise<boolean>
  /** Com a saída pendente, a aba de quem saiu passa a agir como sem conta: a página da conta leva a "Entrar". */
  settlePendingSignOut: () => void
  /** Leva o e-mail de "Criar conta" a "Entrar". No endereço ou no histórico, ele ficaria no aparelho. */
  rememberEmail: (email: string) => void
  readRememberedEmail: () => string
}

const SessionContext = createContext<SessionControl | null>(null)

/** Guarda só na memória quem está com a conta aberta; ao armazenamento do navegador vão só as duas marcas do AD-26. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>({ status: 'loading' })
  const [forgetCount, setForgetCount] = useState(0)
  // A resposta da API e o aviso de outra aba chegam entre dois desenhos da tela e precisam do valor de agora.
  const latestSession = useRef(session)
  const latestChange = useRef(0)
  // Outra aba avisou que a conta pode ter mudado, e a API ainda não respondeu se mudou.
  const isInDoubt = useRef(false)
  // Esta aba espera a resposta de um toque em "Sair". Outra pode descobrir antes que a sessão acabou.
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
      // Quem tocou em "Sair" e descobre que a conta fechou, saiu.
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
    // Com uma sessão por encerrar, a página age como sem conta e não pede nada.
    const answer = canAsk ? await askSession() : null
    // Uma resposta atrasada não pode desfazer o que aconteceu depois dela.
    if (thisChange !== latestChange.current) return
    const next = stateAfterAnswer(latestSession.current, answer, isInDoubt.current)
    const isLost = next.status === 'signed-out' || next.status === 'closed'
    if (isLost && latestSession.current.status === 'open') return forgetLostAccount(next.status)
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

  const retryClosingSession = useCallback(async () => {
    if (!pagePresence.isReady()) await refreshSession()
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

  const leaveInAllTabs = useCallback(() => {
    tellOtherTabs('signed-out')
    forgetAccount('signed-out')
  }, [forgetAccount])

  const signOut = useCallback(async () => {
    hasTriedToSignOut.current = true
    const wasPending = await pagePresence.signOut().catch((error: unknown) => {
      hasTriedToSignOut.current = false
      throw error
    })
    // A aba já esqueceu a conta, e a pessoa pode estar escrevendo em "Entrar".
    if (!hasTriedToSignOut.current) return false
    if (wasPending) leaveInAllTabs()
    // Outra pessoa pode ter entrado antes: as outras abas só conferem, para não fechar a dela.
    else forgetLostAccount('signed-out')
    return true
  }, [forgetLostAccount, leaveInAllTabs])

  const settlePendingSignOut = useCallback(() => {
    if (latestSession.current.status === 'signed-out' && hasPendingSignOut()) change({ status: 'closed' })
  }, [change])

  // Não lê a sessão: em "Você saiu", a aba de quem saiu abriria a conta de quem entrou depois.
  const retryPendingSignOut = useCallback(async () => {
    const wasPending = await pagePresence.retrySignOut()
    const { status } = latestSession.current
    // O aviso da aba que tocou em "Sair" não chegou, e esta ainda mostra a conta.
    if (wasPending && (status === 'open' || status === 'unavailable')) leaveInAllTabs()
  }, [leaveInAllTabs])
  usePendingSignOutRetry(retryPendingSignOut)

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
    // Deixada durante "Saindo…", esta página não terá outra hora de avisar.
    if (hasTriedToSignOut.current) tellOtherTabs('signed-out')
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
      retryClosingSession,
      checkSessionInAllTabs,
      loseAdministration,
      signOut,
      settlePendingSignOut,
      rememberEmail,
      readRememberedEmail,
    }),
    [
      session,
      forgetCount,
      enterAccount,
      refreshSession,
      retryClosingSession,
      checkSessionInAllTabs,
      loseAdministration,
      signOut,
      settlePendingSignOut,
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
