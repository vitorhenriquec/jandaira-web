import { useCallback, useEffect, useState } from 'react'
import { type AccountRole, readAccountRole } from '../api/accounts'
import { ApiFailure } from '../api/client'
import type { CheckRefusal } from '../components/AdministratorPage'

interface Answer {
  attempt: number
  /** A última conta lida, que continua na tela se uma leitura seguinte falha. */
  account?: AccountRole
  failure?: ApiFailure
}

/** Lê a conta de "Mudar papel". [checkRefusal] precisa ser a mesma função entre dois desenhos da tela. */
export function useAccountRole(accountId: string, checkRefusal: CheckRefusal) {
  const [attempt, setAttempt] = useState(0)
  const [answer, setAnswer] = useState<Answer>()

  useEffect(() => {
    const controller = new AbortController()
    readAccountRole(accountId, controller.signal).then(
      (account) => {
        if (!controller.signal.aborted) setAnswer({ attempt, account })
      },
      async (failure: unknown) => {
        if (!(failure instanceof ApiFailure)) throw failure
        if (controller.signal.aborted) return
        await checkRefusal(failure)
        if (!controller.signal.aborted) setAnswer((last) => ({ attempt, account: last?.account, failure }))
      },
    )
    return () => controller.abort()
  }, [accountId, attempt, checkRefusal])

  const isReading = answer?.attempt !== attempt
  return {
    account: answer?.account,
    /** Falso enquanto a conta é lida de novo, ou se a leitura falhou: o papel mostrado pode estar velho. */
    isUpToDate: !isReading && !answer.failure,
    failure: isReading ? undefined : answer.failure,
    readAgain: useCallback(() => setAttempt((count) => count + 1), []),
  }
}
