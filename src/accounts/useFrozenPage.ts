import { useEffect } from 'react'

/** O navegador pode congelar a página ao sair dela e, no "voltar", mostrá-la como estava. */
export function useFrozenPage(onLeave: () => void, onReturn: () => void) {
  useEffect(() => {
    const returnIfFrozen = ({ persisted }: PageTransitionEvent) => {
      if (persisted) onReturn()
    }
    window.addEventListener('pagehide', onLeave)
    window.addEventListener('pageshow', returnIfFrozen)
    return () => {
      window.removeEventListener('pagehide', onLeave)
      window.removeEventListener('pageshow', returnIfFrozen)
    }
  }, [onLeave, onReturn])
}
