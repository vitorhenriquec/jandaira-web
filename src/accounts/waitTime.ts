const SECONDS_IN_A_MINUTE = 60
const SECONDS_IN_AN_HOUR = 3600
const MOST_MINUTES = 60

/** A recusa por excesso de senhas erradas, em "Entrar" e ao confirmar a senha com a conta aberta. */
export function describeTooManyAttempts(waitInSeconds: number): string {
  return `Foram muitas tentativas. Espere ${describeWait(waitInSeconds)} e tente de novo.`
}

/**
 * Quanto esperar, como a tela escreve: até 60 minutos, em minutos; acima, em horas. Sempre para cima: quem espera o
 * tempo que leu já pode tentar.
 */
export function describeWait(seconds: number): string {
  const minutes = Math.ceil(seconds / SECONDS_IN_A_MINUTE)
  if (minutes === 1) return '1 minuto'
  if (minutes <= MOST_MINUTES) return `${minutes} minutos`
  // Acima de 60 minutos, são sempre 2 horas ou mais.
  return `${Math.ceil(seconds / SECONDS_IN_AN_HOUR)} horas`
}
