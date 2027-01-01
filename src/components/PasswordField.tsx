import type { ComponentProps } from 'react'
import { FormField } from './FormField'
import { PasswordVisibilityButton } from './PasswordVisibilityButton'

interface PasswordFieldProps extends Omit<ComponentProps<typeof FormField>, 'type' | 'action' | 'autoComplete'> {
  autoComplete: 'current-password' | 'new-password'
  isVisible: boolean
  /** Sem ele, o campo não tem o olho: acompanha o que outro campo da mesma tela mostra ou esconde. */
  onToggleVisibility?: () => void
}

/** Campo de senha de qualquer tela, com o olho que a mostra e a esconde. */
export function PasswordField({ isVisible, onToggleVisibility, ...field }: PasswordFieldProps) {
  return (
    <FormField
      {...field}
      type={isVisible ? 'text' : 'password'}
      action={onToggleVisibility && <PasswordVisibilityButton isVisible={isVisible} onToggle={onToggleVisibility} />}
    />
  )
}
