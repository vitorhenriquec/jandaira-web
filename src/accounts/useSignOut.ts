import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { ApiFailure } from '../api/client'
import { useSession } from './SessionProvider'

const OFFLINE_MESSAGE =
  'Não deu para sair, porque a internet caiu. Sua conta continua aberta neste aparelho. Tente de novo quando a internet voltar.'
const SERVER_MESSAGE =
  'Não conseguimos falar com a Jandaira. Sua conta pode continuar aberta neste aparelho. Tente sair de novo em alguns minutos.'

/** O toque em "Sair": leva à tela da saída ou diz por que não deu certo. */
export function useSignOut() {
  const { session, signOut } = useSession()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [failure, setFailure] = useState<string>()
  const [isSigningOut, setIsSigningOut] = useState(false)
  // O estado só muda no próximo desenho da tela; dois toques rápidos passariam por ele.
  const signingOut = useRef(false)

  // A mensagem vale só para a página e a conta em que a falha aconteceu.
  useEffect(() => setFailure(undefined), [pathname, session.status])

  async function leave() {
    if (signingOut.current) return
    signingOut.current = true
    setFailure(undefined)
    setIsSigningOut(true)
    try {
      await signOut()
      navigate('/voce-saiu', { replace: true })
    } catch (error) {
      if (!(error instanceof ApiFailure)) throw error
      setFailure(error.reason === 'offline' ? OFFLINE_MESSAGE : SERVER_MESSAGE)
    } finally {
      signingOut.current = false
      setIsSigningOut(false)
    }
  }

  return { failure, isSigningOut, leave }
}
