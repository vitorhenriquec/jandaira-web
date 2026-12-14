import type { ReactNode } from 'react'
import { FieldError, Input, Label, Text, TextField } from 'react-aria-components'

interface FormFieldProps {
  name: string
  label: string
  type?: 'text' | 'email' | 'password'
  autoComplete: string
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  error?: string
  /** Para o campo que mostra o erro em outro lugar, e não na frase abaixo dele. */
  isInvalid?: boolean
  help?: string
  maxLength?: number
  /** Identificador de outro texto que o leitor de tela lê ao entrar no campo. */
  describedBy?: string
  /** Botão dentro do campo, no fim dele. */
  action?: ReactNode
  children?: ReactNode
}

/** Campo com nome, ajuda e erro. O React Aria liga os três ao campo, para o leitor de tela. */
export function FormField({
  label,
  help,
  error,
  isInvalid = error !== undefined,
  describedBy,
  action,
  children,
  type = 'text',
  ...field
}: FormFieldProps) {
  return (
    <TextField
      {...field}
      type={type}
      className="field"
      aria-describedby={describedBy}
      isInvalid={isInvalid}
      isRequired
      validationBehavior="aria"
    >
      <Label className="field-label">{label}</Label>
      {help && (
        <Text slot="description" className="field-help">
          {help}
        </Text>
      )}
      <div className="field-row">
        <Input
          className="field-input"
          // Pelo nome, e não pelo tipo: a senha visível também é do tipo "text".
          autoCapitalize={field.autoComplete === 'name' ? 'words' : 'none'}
          autoCorrect="off"
          spellCheck={false}
        />
        {action}
      </div>
      {error && <FieldError className="error-text">{error}</FieldError>}
      {children}
    </TextField>
  )
}
