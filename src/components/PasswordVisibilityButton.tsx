import { useEffect, useState } from 'react'

const OPEN_EYE = 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6'
const CLOSED_EYE = 'M2.5 9.5c2 3.6 5.4 5.5 9.5 5.5s7.5-1.9 9.5-5.5M12 15v3.5M5.8 13.2l-2 2.8M18.2 13.2l2 2.8'

interface PasswordVisibilityButtonProps {
  isVisible: boolean
  onToggle: () => void
}

/**
 * Olho aberto: a senha está à mostra. Olho fechado: está escondida. O nome diz o que o toque faz e
 * aparece com o mouse ou o teclado sobre o olho; como ele muda, dispensa aria-pressed.
 */
export function PasswordVisibilityButton({ isVisible, onToggle }: PasswordVisibilityButtonProps) {
  const name = isVisible ? 'Esconder a senha' : 'Mostrar a senha'
  const { isDismissed, restore } = useDismissWithEscape()
  return (
    <button
      type="button"
      className="field-button"
      aria-label={name}
      onClick={onToggle}
      onFocus={restore}
      onPointerEnter={restore}
    >
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
        <path d={isVisible ? OPEN_EYE : CLOSED_EYE} />
      </svg>
      {/* O leitor de tela já lê o nome do botão. */}
      {!isDismissed && (
        <span className="tooltip" aria-hidden="true">
          {name}
        </span>
      )}
    </button>
  )
}

/** Com letra grande, a descrição pode cobrir o rótulo do campo. Esc a fecha sem mexer no foco nem no mouse. */
function useDismissWithEscape() {
  const [isDismissed, setIsDismissed] = useState(false)
  useEffect(() => {
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsDismissed(true)
    }
    document.addEventListener('keydown', dismiss)
    return () => document.removeEventListener('keydown', dismiss)
  }, [])
  return { isDismissed, restore: () => setIsDismissed(false) }
}
