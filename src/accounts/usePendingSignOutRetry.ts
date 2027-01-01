import { useEffect } from 'react'

const MINUTE_IN_MS = 60_000

/**
 * Tenta concluir a saída pendente quando a internet volta. A API também pode voltar sem que a rede tenha caído, e disso
 * o navegador não avisa: por isso, também a cada minuto.
 */
export function usePendingSignOutRetry(retry: () => Promise<void>) {
  useEffect(() => {
    const tryAgain = () => void retry()
    window.addEventListener('online', tryAgain)
    const timer = setInterval(tryAgain, MINUTE_IN_MS)
    return () => {
      window.removeEventListener('online', tryAgain)
      clearInterval(timer)
    }
  }, [retry])
}
