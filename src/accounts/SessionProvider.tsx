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

// O aviso entre abas é sempre este, sem nenhum dado da pessoa.
const CHANNEL_NAME = 'jandaira-session'
const SIGNED_OUT_MESSAGE = 'signed-out'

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
  const otherTabs = useRef<BroadcastChannel>(null)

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

  const signOut = useCallback(async () => {
    await closeSession()
    otherTabs.current?.postMessage(SIGNED_OUT_MESSAGE)
    forgetAccount('signed-out')
  }, [forgetAccount])

  useEffect(() => {
    const channel = new BroadcastChannel(CHANNEL_NAME)
    channel.onmessage = () => forgetAccount('signed-out')
    otherTabs.current = channel
    return () => channel.close()
  }, [forgetAccount])

  // O navegador pode congelar a página ao sair dela e, no "voltar", mostrá-la como estava.
  useEffect(() => {
    // Sem flushSync, a página seria congelada ainda com o nome da pessoa.
    const forgetBeforeFreezing = () => flushSync(() => forgetAccount('loading'))
    const askAfterFreezing = ({ persisted }: PageTransitionEvent) => {
      if (persisted) void refreshSession()
    }
    window.addEventListener('pagehide', forgetBeforeFreezing)
    window.addEventListener('pageshow', askAfterFreezing)
    return () => {
      window.removeEventListener('pagehide', forgetBeforeFreezing)
      window.removeEventListener('pageshow', askAfterFreezing)
    }
  }, [forgetAccount, refreshSession])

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
