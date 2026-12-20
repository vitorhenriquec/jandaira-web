import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { closeSession, readSession, type Session } from '../api/accounts'
import { ApiFailure } from '../api/client'
import { openState, type SessionAnswer, type SessionState, stateAfterAnswer } from './sessionState'
import { useFrozenPage } from './useFrozenPage'
import { tellOtherTabs, useOtherTabs } from './useOtherTabs'

interface SessionControl {
  session: SessionState
  /** Muda cada vez que a página esquece a conta. O que a pessoa digitou precisa sumir junto. */
  forgetCount: number
  /** Recebe a conta que a API acabou de abrir, pelo cadastro ou por "Entrar", e avisa as outras abas. */
  receiveSession: (session: Session, isFormOnScreen: boolean) => Promise<void>
  refreshSession: () => Promise<void>
  /** A API confirmou que esta conta tirou o próprio papel de Administrador: vale na tela sem outro pedido. */
  loseAdministration: (accountId: string) => void
  /** Só termina bem quando a API confirma a saída. */
  signOut: () => Promise<void>
  /** Leva o e-mail de "Criar conta" a "Entrar". No endereço ou no histórico, ele ficaria no aparelho. */
  rememberEmail: (email: string) => void
  readRememberedEmail: () => string
}

const SessionContext = createContext<SessionControl | null>(null)

/** Guarda só na memória quem está com a conta aberta; nada vai para o armazenamento do navegador. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>({ status: 'loading' })
  const [forgetCount, setForgetCount] = useState(0)
  // A resposta da API e o aviso de outra aba chegam entre dois desenhos da tela e precisam do valor de agora.
  const latestSession = useRef(session)
  const latestChange = useRef(0)
  // Outra aba avisou que a conta pode ter mudado, e a API ainda não respondeu se mudou.
  const isInDoubt = useRef(false)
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
    (status: 'signed-out' | 'loading') => {
      change({ status })
      rememberedEmail.current = ''
      setForgetCount((count) => count + 1)
    },
    [change],
  )

  const refreshSession = useCallback(async () => {
    const thisChange = ++latestChange.current
    const answer = await askSession()
    // Uma resposta atrasada não pode desfazer o que aconteceu depois dela.
    if (thisChange !== latestChange.current) return
    const next = stateAfterAnswer(latestSession.current, answer, isInDoubt.current)
    if (latestSession.current.status !== 'open' || next.status !== 'signed-out') return change(next)
    forgetAccount('signed-out')
    // A resposta da saída pode ter se perdido: quem descobre depois que a conta fechou avisa as outras abas.
    // Se há outra conta aberta, elas só conferem, para não fechar a aba de quem entrou.
    tellOtherTabs(answer === null ? 'signed-out' : 'check-session')
  }, [change, forgetAccount])

  useOtherTabs(
    useCallback(
      (message) => {
        if (message === 'signed-out') return forgetAccount('signed-out')
        // Sem conta aberta, não há o que fechar, e quem está escrevendo em um formulário continua.
        const { status } = latestSession.current
        if (status !== 'open' && status !== 'loading') return
        isInDoubt.current = true
        void refreshSession()
      },
      [forgetAccount, refreshSession],
    ),
  )

  const receiveSession = useCallback(
    async (opened: Session, isFormOnScreen: boolean) => {
      tellOtherTabs('check-session')
      // Se o formulário sumiu durante o envio, a pessoa pode já ter saído em outra aba: só a API sabe.
      if (isFormOnScreen) change(openState(opened))
      else await refreshSession()
    },
    [change, refreshSession],
  )

  const signOut = useCallback(async () => {
    await closeSession()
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
  const forgetBeforeFreezing = useCallback(() => flushSync(() => forgetAccount('loading')), [forgetAccount])
  useFrozenPage(forgetBeforeFreezing, refreshSession)

  const control = useMemo(
    () => ({
      session,
      forgetCount,
      receiveSession,
      refreshSession,
      loseAdministration,
      signOut,
      rememberEmail,
      readRememberedEmail,
    }),
    [
      session,
      forgetCount,
      receiveSession,
      refreshSession,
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
