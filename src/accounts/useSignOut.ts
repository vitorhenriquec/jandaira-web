import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useSession } from './SessionProvider'

/** O toque em "Sair": leva à tela da saída, com ou sem internet. */
export function useSignOut() {
  const { signOut } = useSession()
  const navigate = useNavigate()
  const [isSigningOut, setIsSigningOut] = useState(false)
  // O estado só muda no próximo desenho da tela; dois toques rápidos passariam por ele.
  const signingOut = useRef(false)

  async function leave() {
    if (signingOut.current) return
    signingOut.current = true
    setIsSigningOut(true)
    try {
      if (await signOut()) navigate('/voce-saiu', { replace: true })
    } finally {
      signingOut.current = false
      setIsSigningOut(false)
    }
  }

  return { isSigningOut, leave }
}
