export const MAXIMUM_EMAIL_LENGTH = 254

export const emailMessages: Record<string, string> = {
  REQUIRED: 'Escreva seu e-mail.',
  INCOMPLETE: 'O e-mail está incompleto. Escreva como neste exemplo: nome@exemplo.com',
}

/** Confere o que dá para saber sem a API. Devolve os mesmos códigos dela. */
export function checkEmail(text: string): string[] {
  const email = text.trim()
  if (email === '') return ['REQUIRED']
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? [] : ['INCOMPLETE']
}
