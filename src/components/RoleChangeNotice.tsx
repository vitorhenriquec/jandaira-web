import { useState } from 'react'
import { ALREADY_CHANGED, describeRoleFailure, describeSaved, isAlreadyChanged } from '../accounts/roleChange'
import { type RoleNotice, useRoleNotice } from '../accounts/RoleNoticeProvider'
import { changeRole } from '../api/accounts'
import type { CheckRefusal } from './AdministratorPage'
import { FocusedMessage } from './FocusedMessage'
import { useIsOnScreen } from './useIsOnScreen'

interface RoleChangeNoticeProps {
  notice: RoleNotice
  checkRefusal: CheckRefusal
  /** O papel escrito na lista pode estar velho. */
  onListOutdated: () => void
}

/** "Pronto", depois de mudar um papel, com "Desfazer" até a mensagem sumir. */
export function RoleChangeNotice({ notice, checkRefusal, onListOutdated }: RoleChangeNoticeProps) {
  const { isUndoing, failure, undo } = useUndo(notice, checkRefusal, onListOutdated)
  return (
    <div className="notice notice-actions">
      <FocusedMessage>{notice.text}</FocusedMessage>
      <div role="alert">{failure && <p className="error-text">{failure}</p>}</div>
      {notice.undo && (
        <button
          type="button"
          className="button button-secondary"
          aria-disabled={isUndoing || undefined}
          onClick={() => void undo()}
        >
          Desfazer
        </button>
      )}
    </div>
  )
}

function useUndo(notice: RoleNotice, checkRefusal: CheckRefusal, onListOutdated: () => void) {
  const { showNotice } = useRoleNotice()
  const isOnScreen = useIsOnScreen()
  const [isUndoing, setIsUndoing] = useState(false)
  const [failure, setFailure] = useState<string>()

  /** A lista se atualiza mesmo se a mensagem já sumiu: o papel mudou. */
  function finish(text: string) {
    onListOutdated()
    if (isOnScreen.current) showNotice({ text })
  }

  async function undo() {
    if (!notice.undo || isUndoing) return
    setIsUndoing(true)
    setFailure(undefined)
    try {
      // Só as mudanças entre "Sem papel" e Revisor têm "Desfazer": quem fica sem papel perdeu o de Revisor.
      finish(describeSaved(await changeRole(notice.undo.accountId, notice.undo.request), 'REVIEWER'))
    } catch (failed) {
      if (isAlreadyChanged(failed)) return finish(ALREADY_CHANGED)
      await checkRefusal(failed)
      setFailure(describeRoleFailure(failed))
    } finally {
      setIsUndoing(false)
    }
  }

  return { isUndoing, failure, undo }
}
