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
  help?: string
  maxLength?: number
  /** Identificador de outro texto que o leitor de tela lê ao entrar no campo. */
  describedBy?: string
  children?: ReactNode
}

/** Campo com nome, ajuda e erro. O React Aria liga os três ao campo, para o leitor de tela. */
export function FormField({ label, help, error, describedBy, children, type = 'text', ...field }: FormFieldProps) {
  return (
    <TextField
      {...field}
      type={type}
      className="field"
      aria-describedby={describedBy}
      isInvalid={error !== undefined}
      isRequired
      validationBehavior="aria"
    >
      <Label className="field-label">{label}</Label>
      {help && (
        <Text slot="description" className="field-help">
          {help}
        </Text>
      )}
      <Input className="field-input" autoCapitalize={type === 'text' ? 'words' : 'none'} spellCheck={false} />
      <FieldError className="error-text">{error}</FieldError>
      {children}
    </TextField>
  )
}
