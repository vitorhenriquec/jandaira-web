import type { MouseEvent, ReactNode } from 'react'

interface SubmitButtonProps {
  children: ReactNode
  /**
   * Só enquanto a API responde, nas telas sem texto de espera. Com aria-disabled, e não disabled, o foco fica no
   * botão; quem envia ignora o toque enquanto espera.
   */
  isWaiting?: boolean
}

/** Botão que envia o formulário. Nunca fica desativado por falta de algo: se algo falta, a tela diz o quê. */
export function SubmitButton({ children, isWaiting = false }: SubmitButtonProps) {
  return (
    <button type="submit" className="button" onMouseDown={keepFieldFocused} aria-disabled={isWaiting || undefined}>
      {children}
    </button>
  )
}

/**
 * No clique, o campo perderia o foco, um erro apareceria acima do botão e ele fugiria do ponteiro
 * antes de o clique terminar.
 */
function keepFieldFocused(event: MouseEvent) {
  event.preventDefault()
}
