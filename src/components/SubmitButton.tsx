import type { MouseEvent, ReactNode } from 'react'

/** Botão que envia o formulário. Nunca fica desativado: se algo falta, a tela diz o quê. */
export function SubmitButton({ children }: { children: ReactNode }) {
  return (
    <button type="submit" className="button" onMouseDown={keepFieldFocused}>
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
