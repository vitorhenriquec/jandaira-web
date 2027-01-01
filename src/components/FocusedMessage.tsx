import { type ReactNode, useEffect, useRef } from 'react'

/** Texto que recebe o foco ao aparecer e cada vez que muda: o leitor de tela o lê, e o Tab segue a partir dele. */
export function FocusedMessage({ children }: { children: ReactNode }) {
  const message = useRef<HTMLParagraphElement>(null)
  useEffect(() => message.current?.focus(), [children])
  return (
    <p ref={message} tabIndex={-1} className="long-word">
      {children}
    </p>
  )
}
