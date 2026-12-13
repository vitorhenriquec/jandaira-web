const steps = [
  { title: 'Escreva do seu jeito', text: 'Comece com poucas linhas ou parta da aula de um colega.' },
  { title: 'Confira', text: 'O próprio editor traz a orientação de que você precisa.' },
  {
    title: 'Imprima para todos',
    text: 'A mesma aula vira plano, ficha do intérprete, folha do aluno e documento da escola.',
  },
]

export function Home() {
  return (
    <>
      <title>Início | Jandaira</title>
      <section className="intro">
        <h1>Prepare a aula uma vez. Ela sai pronta para todos.</h1>
        <p>Não é mais uma coisa para preencher. É uma coisa para facilitar sua vida.</p>
        <a className="button" href="#como-funciona">
          Ver como vai funcionar
        </a>
      </section>
      <section aria-labelledby="como-funciona">
        <h2 id="como-funciona" tabIndex={-1}>
          Como vai funcionar
        </h2>
        <p>A Jandaira está em construção. Este é o plano:</p>
        <ol className="cards">
          {steps.map((step) => (
            <li className="card" key={step.title}>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}
