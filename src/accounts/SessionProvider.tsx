import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { readSession, type Session } from '../api/accounts'
import { ApiFailure } from '../api/client'

type SessionState =
  | { status: 'loading' }
  | { status: 'open'; accountName: string }
  | { status: 'closed' }
  // Não deu para perguntar à API, então não sabemos se há conta aberta.
  | { status: 'unavailable' }

interface SessionControl {
  session: SessionState
  openSession: (session: Session) => void
  refreshSession: () => Promise<void>
}

const SessionContext = createContext<SessionControl | null>(null)

/** Guarda só na memória quem está com a conta aberta; nada vai para o armazenamento do navegador. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>({ status: 'loading' })
  const latestChange = useRef(0)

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

  const control = useMemo(
    () => ({ session, openSession, refreshSession }),
    [session, openSession, refreshSession],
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
