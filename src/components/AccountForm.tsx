import type { FormEvent, ReactNode, RefObject } from 'react'
import { SubmitButton } from './SubmitButton'

interface AccountFormProps {
  ref: RefObject<HTMLFormElement | null>
  onSubmit: (event: FormEvent) => void
  submitLabel: string
  /** O que a tela diz enquanto espera a API, como "Entrando…". */
  sendingLabel: string
  isSending: boolean
  /** Por que o envio não chegou à Jandaira. */
  failure?: string
  children: ReactNode
}

/** Formulário de criar conta e de entrar: aviso no começo, campos, falha do envio, botão e espera. */
export function AccountForm({
  ref,
  onSubmit,
  submitLabel,
  sendingLabel,
  isSending,
  failure,
  children,
}: AccountFormProps) {
  return (
    <form ref={ref} className="form" noValidate onSubmit={onSubmit}>
      <p className="form-note">Preencha todos os campos.</p>
      {children}
      {/* Vazios até haver aviso: o leitor de tela só anuncia o que muda em uma área que já existe. */}
      <div role="alert">{failure && <p className="error-text">{failure}</p>}</div>
      <SubmitButton>{submitLabel}</SubmitButton>
      <p role="status" className="form-status">
        {isSending && sendingLabel}
      </p>
    </form>
  )
}
