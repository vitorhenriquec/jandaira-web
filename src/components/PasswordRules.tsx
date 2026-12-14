import { checkPasswordRules, describeRepeated, type PasswordRuleState } from '../accounts/passwordRule'

const ruleTexts: Record<string, string> = {
  TOO_SHORT: 'Pelo menos 10 caracteres',
  MISSING_UPPERCASE: 'Uma letra maiúscula, de A a Z',
  MISSING_LOWERCASE: 'Uma letra minúscula, de a a z',
  MISSING_DIGIT: 'Um número, de 0 a 9',
  MISSING_SYMBOL: 'Um sinal, como ! ? @ # ou -',
  REPEATED_CHARACTER: 'Nenhum caractere repetido',
}

const CHECK_MARK = 'M4 11.5l4.5 4.5L18 6'
const EMPTY_CIRCLE = 'M11 3.5a7.5 7.5 0 1 0 0 15a7.5 7.5 0 1 0 0-15'

const states: Record<PasswordRuleState, { word: string; icon: string }> = {
  met: { word: 'Certo', icon: CHECK_MARK },
  missing: { word: 'Falta', icon: EMPTY_CIRCLE },
  repeated: { word: 'Repetiu', icon: EMPTY_CIRCLE },
}

interface PasswordRulesProps {
  id: string
  password: string
  problems: string[]
  isPasswordVisible: boolean
}

/**
 * As regras ficam sempre à vista e mudam a cada letra. Não são uma região viva: o leitor de tela as lê
 * ao entrar no campo, sem interromper quem digita.
 */
export function PasswordRules({ id, password, problems, isPasswordVisible }: PasswordRulesProps) {
  return (
    <div id={id} className="password-rules">
      <p>A senha precisa ter:</p>
      {/* Sem marcadores, o Safari com VoiceOver só anuncia a lista se o papel estiver escrito. */}
      <ul role="list">
        {checkPasswordRules(problems).map(({ code, state }) => (
          <li key={code} className={`password-rule password-rule-${state}`}>
            <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" aria-hidden="true">
              <path d={states[state].icon} />
            </svg>
            {/* Sem este espaço, o leitor de tela leria a regra e a palavra grudadas. */}
            <span>{ruleTexts[code]} </span>
            <span className="password-rule-state">{states[state].word}</span>
            {state === 'repeated' && (
              <span className="password-rule-hint"> {describeRepeated(password, isPasswordVisible)}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
