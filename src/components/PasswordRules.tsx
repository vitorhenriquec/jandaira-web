const rules = [
  'Pelo menos 10 caracteres',
  'Uma letra maiúscula, de A a Z',
  'Uma letra minúscula, de a a z',
  'Um número, de 0 a 9',
  'Um sinal, como ! ? @ # ou -',
  'Nenhum caractere repetido',
]

/** As regras ficam sempre à vista, antes e depois de um erro. */
export function PasswordRules({ id }: { id: string }) {
  return (
    <div id={id} className="password-rules">
      <p>A senha precisa ter:</p>
      <ul>
        {rules.map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>
    </div>
  )
}
