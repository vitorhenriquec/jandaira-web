import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { flushSync } from 'react-dom'
import { closeSession, readSession, type Session } from '../api/accounts'
import { ApiFailure } from '../api/client'
import { useFrozenPage } from './useFrozenPage'
import { useOtherTabs } from './useOtherTabs'

type SessionState =
  | { status: 'loading' }
  | { status: 'open'; accountName: string }
  | { status: 'closed' }
  // A pessoa acabou de sair, nesta aba ou em outra.
  | { status: 'signed-out' }
  // Não deu para perguntar à API, então não sabemos se há conta aberta.
  | { status: 'unavailable' }

interface SessionControl {
  session: SessionState
  /** Muda cada vez que a página esquece a conta. O que a pessoa digitou precisa sumir junto. */
  forgetCount: number
  openSession: (session: Session) => void
  refreshSession: () => Promise<void>
  /** Só termina bem quando a API confirma a saída. */
  signOut: () => Promise<void>
}

const SessionContext = createContext<SessionControl | null>(null)

/** Guarda só na memória quem está com a conta aberta; nada vai para o armazenamento do navegador. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>({ status: 'loading' })
  const [forgetCount, setForgetCount] = useState(0)
  const latestChange = useRef(0)
  const previousStatus = useRef(session.status)

  const openSession = useCallback(({ accountName }: Session) => {
    latestChange.current++
    setSession({ status: 'open', accountName })
  }, [])

  const refreshSession = useCallback(async () => {
    const thisChange = ++latestChange.current
    const update = await readState()
    // Uma resposta atrasada não pode desfazer o que aconteceu depois dela.
    if (thisChange === latestChange.current) setSession(update)
  }, [])

  /** Tira da memória tudo o que é da pessoa e descarta as respostas que ainda vão chegar. */
  const forgetAccount = useCallback((status: 'signed-out' | 'loading') => {
    latestChange.current++
    setSession({ status })
    setForgetCount((count) => count + 1)
  }, [])

  const tellOtherTabs = useOtherTabs(useCallback(() => forgetAccount('signed-out'), [forgetAccount]))

  const signOut = useCallback(async () => {
    await closeSession()
    tellOtherTabs()
    forgetAccount('signed-out')
  }, [forgetAccount, tellOtherTabs])

  // A resposta da saída pode ter se perdido: quem descobre depois que a conta fechou avisa as outras abas.
  useEffect(() => {
    if (previousStatus.current === 'open' && session.status === 'closed') tellOtherTabs()
    previousStatus.current = session.status
  }, [session.status, tellOtherTabs])

  // Sem flushSync, a página seria congelada ainda com o nome da pessoa.
  const forgetBeforeFreezing = useCallback(() => flushSync(() => forgetAccount('loading')), [forgetAccount])
  useFrozenPage(forgetBeforeFreezing, refreshSession)

  const control = useMemo(
    () => ({ session, forgetCount, openSession, refreshSession, signOut }),
    [session, forgetCount, openSession, refreshSession, signOut],
  )
  return <SessionContext value={control}>{children}</SessionContext>
}

export function useSession(): SessionControl {
  const control = useContext(SessionContext)
  if (!control) throw new Error('useSession precisa estar dentro de SessionProvider')
  return control
}

async function readState(): Promise<(previous: SessionState) => SessionState> {
  try {
    const session = await readSession()
    return () => (session ? { status: 'open', accountName: session.accountName } : { status: 'closed' })
  } catch (error) {
    if (!(error instanceof ApiFailure)) throw error
    // Uma falha passageira não apaga o que já sabíamos.
    return (previous) => (previous.status === 'loading' ? { status: 'unavailable' } : previous)
  }
}
