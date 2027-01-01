import { useState } from 'react'
import { flushSync } from 'react-dom'

export function usePasswordVisibility() {
  const [isVisible, setIsVisible] = useState(false)
  return {
    isVisible,
    toggle: () => setIsVisible(!isVisible),
    /**
     * Para chamar antes do envio: com a senha à mostra, o campo é texto comum, e o navegador poderia
     * guardá-lo no aparelho. Sem flushSync, o envio começaria antes de o campo mudar na tela.
     */
    hideNow: () => flushSync(() => setIsVisible(false)),
  }
}
