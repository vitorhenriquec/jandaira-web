/** O código da mensagem "Código para trocar sua senha" tem sempre 6 números (AD-31). */
export const CODE_LENGTH = 6

/** O que a tela sabe do código sem perguntar à API. Só 'ok' vai à API: o resto não gasta tentativa. */
export type CodeCheck =
  | { status: 'empty' }
  | { status: 'missing'; count: number }
  | { status: 'long' }
  | { status: 'ok'; code: string }

/** Como a pessoa escreve ou cola, "482 913" ou "482-913": espaço e traço entre os números não contam. */
export function normalizeCode(text: string): string {
  return text.replace(/[\s-]/g, '')
}

export function checkCode(text: string): CodeCheck {
  const code = normalizeCode(text)
  if (code === '') return { status: 'empty' }
  if (code.length < CODE_LENGTH) return { status: 'missing', count: CODE_LENGTH - code.length }
  if (code.length > CODE_LENGTH) return { status: 'long' }
  return { status: 'ok', code }
}

/** O texto aprovado de cada código que não vai à API. */
export function describeCodeCheck(check: CodeCheck): string | undefined {
  switch (check.status) {
    case 'empty':
      return 'Escreva o código que chegou por e-mail.'
    case 'missing':
      return `O código tem ${CODE_LENGTH} números. ${check.count === 1 ? 'Falta 1' : `Faltam ${check.count}`}.`
    case 'long':
      return `O código tem só ${CODE_LENGTH} números. Confira o que você escreveu.`
    case 'ok':
      return undefined
  }
}
