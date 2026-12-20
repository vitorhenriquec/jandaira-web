import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { Outlet } from 'react-router'
import type { ChangeRoleRequest } from '../api/accounts'
import { useSession } from './SessionProvider'

/** A mensagem da lista depois de mudar um papel. */
export interface RoleNotice {
  text: string
  /** O pedido que devolve o papel de antes. Sem ele, a mensagem não traz "Desfazer". */
  undo?: { accountId: string; request: ChangeRoleRequest }
}

interface RoleNoticeControl {
  notice: RoleNotice | undefined
  showNotice: (notice: RoleNotice) => void
  clearNotice: () => void
}

const RoleNoticeContext = createContext<RoleNoticeControl | null>(null)

/**
 * Rota-mãe de "Usuários" e "Mudar papel": leva a mensagem de uma à outra só na memória. No histórico do navegador,
 * o nome da pessoa ficaria no aparelho e voltaria ao recarregar.
 */
export function RoleNoticeProvider() {
  const { forgetCount } = useSession()
  const [notice, setNotice] = useState<RoleNotice>()
  const [shownTo, setShownTo] = useState(forgetCount)
  // A página esqueceu a conta: o nome na mensagem some no mesmo desenho, antes de a página ser congelada.
  if (shownTo !== forgetCount) {
    setShownTo(forgetCount)
    setNotice(undefined)
  }
  const clearNotice = useCallback(() => setNotice(undefined), [])
  const control = useMemo(() => ({ notice, showNotice: setNotice, clearNotice }), [notice, clearNotice])
  return (
    <RoleNoticeContext value={control}>
      <Outlet />
    </RoleNoticeContext>
  )
}

export function useRoleNotice(): RoleNoticeControl {
  const control = useContext(RoleNoticeContext)
  if (!control) throw new Error('useRoleNotice precisa estar dentro de RoleNoticeProvider')
  return control
}
