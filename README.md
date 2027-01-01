# jandaira-web

Site da Jandaira, plataforma educacional sem fins lucrativos. Iniciativa independente, sem vínculo com o governo.

React, TypeScript e Vite. Você só precisa do Docker.

## Rodar

Suba antes os serviços, na pasta `../jandaira-infra`, com `./scripts/iniciar.sh`.

```sh
docker compose up -d --build --wait   # site em http://localhost:8080, pelo Caddy da infra
docker compose run --rm --build tests # testes no navegador, sobre a imagem recém-construída
JANDAIRA_ADMINISTRADOR=$(./scripts/preparar-administrador.sh) docker compose run --rm journey
                                      # cria contas de verdade, sai e entra de novo, com a API real e por HTTPS
docker compose run --rm api-types     # refaz src/api/schema.ts a partir da API ligada
docker compose up dev                 # tela que se atualiza sozinha, em http://localhost:5173
```

O modo `dev` não alcança a API, então criar conta e entrar ali sempre falham; para isso, use o endereço HTTPS de [HTTPS na sua máquina](#https-na-sua-máquina).

`tests` confere os tipos, as regras (Vitest) e as telas no navegador (Playwright), com uma API simulada. O arquivo `src/api/schema.ts` é gerado: não o edite à mão.

Os testes não usam os serviços da infra, só a rede dela. Se você baixou apenas este repositório, crie a rede antes com `docker network create jandaira_interna`. Para usar `jandaira-infra` depois, rode `docker compose down` e apague a rede com `docker network rm jandaira_interna`, porque a infra cria a própria.

Cada proposta para `develop` ou `main` roda os mesmos testes no GitHub, com os do navegador divididos em três partes ao mesmo tempo.

A imagem dos testes ocupa cerca de 3,6 GB, porque traz os navegadores.

Classes, funções, estilos e testes têm nome em inglês. Textos, endereços das telas, comentários e documentos ficam em português.

## HTTPS na sua máquina

O cookie da sessão só funciona por HTTPS. Em `../jandaira-infra`, crie o arquivo `.env`, que o Git ignora, com esta linha, e rode `./scripts/iniciar.sh`:

```sh
JANDAIRA_ENDERECO=":80, https://jandaira.localhost"
```

Depois, abra `https://jandaira.localhost:8443`. O navegador avisa que não conhece o certificado, porque ele foi criado na sua máquina. `http://localhost:8080` continua funcionando.

A `journey` precisa desse endereço, da infra em modo de desenvolvimento (`./scripts/iniciar.sh dev`, com o Mailpit) e da API e do worker de `../jandaira-back` ligados. Ela lê o link de confirmação no Mailpit. Uma das jornadas pede a mensagem de confirmação de novo e, para isso, espera 1 minuto: a mensagem do cadastro conta no limite de 1 pedido por minuto. Ela deixa contas no banco local. Para apagar só essas contas, rode em `../jandaira-infra`:

```sh
docker compose exec postgres psql -U postgres -d jandaira -c "DELETE FROM accounts.role_history WHERE account_id IN (SELECT id FROM accounts.accounts WHERE email LIKE 'jornada-%@jandaira.invalid') OR changed_by IN (SELECT id FROM accounts.accounts WHERE email LIKE 'jornada-%@jandaira.invalid'); DELETE FROM accounts.accounts WHERE email LIKE 'jornada-%@jandaira.invalid'"
```

O histórico de papéis só se apaga assim, com o usuário `postgres`: o usuário da API não pode. Saem as mudanças das contas da jornada e as feitas pelo administrador dela, com as marcas de aviso enviado. Os pedidos de código de troca de senha dessas contas vão junto com elas; os de e-mails sem conta ficam.

A jornada de "Esqueci a senha" lê o código na mensagem "Código para trocar sua senha", no Mailpit, e troca a senha de uma conta criada por ela. Ela espera 1 minuto entre dois pedidos de código, por causa do limite. Outra jornada erra o código 5 vezes, com e sem conta: a tela conta as tentativas que a API diz em `remainingAttempts`, e o código deixa de valer.

A API também limita os pedidos de código: por e-mail, 1 por minuto, 5 por hora e 10 por dia; por rede, 60 por hora. A resposta diz em `limit` qual limite barrou, e cada um tem o seu texto em `src/accounts/resetCodeFailure.ts`. Se a sua rede foi barrada, apague as contagens, que são os próprios pedidos; os códigos já enviados deixam de valer:

```sh
docker compose exec postgres psql -U postgres -d jandaira -c "DELETE FROM accounts.password_reset_requests"
```

A jornada da Administração entra com uma conta administradora. `./scripts/preparar-administrador.sh` a cria pelo site, confirma o e-mail pelo Mailpit e dá o papel com o comando de `../jandaira-back`, como no servidor, e escreve só o e-mail. Com ela, a jornada dá o papel de Revisor a uma conta criada na hora, lê o aviso no Mailpit e desfaz. Depois, com a senha, dá o de Administrador a outra conta, lê o aviso e o tira. O comando roda na sua máquina, e não na `journey`, para o container dos testes não controlar o Docker. Sem `JANDAIRA_ADMINISTRADOR`, só essa jornada falha.

A `journey` também erra senhas de propósito. Depois de 100 erros em 15 minutos, a Jandaira barra a entrada de toda a sua rede, e a tela pede para esperar. Para não esperar, apague as contagens, que neste computador são só suas:

```sh
docker compose exec postgres psql -U postgres -d jandaira -c "DELETE FROM accounts.failed_sign_ins"
```

Criar conta também tem limite por rede: 60 contas em 1 hora, ou 20 respostas "já existe uma conta" em 15 minutos. A resposta diz em `limit` qual barrou, e o texto de cada um está em `src/accounts/signUpRefusal.ts`. Uma rodada da `journey` cria 38 contas na mesma rede. Por isso, a segunda rodada na mesma hora passa das 60 e falha. Antes de repetir, apague as contagens; apagar as contas não basta:

```sh
docker compose exec postgres psql -U postgres -d jandaira -c "DELETE FROM accounts.counted_sign_ups"
```

## A conta fecha com o navegador

Um navegador que restaura as abas restaura também o cookie da sessão. Por isso, a conta fecha depois de 10 minutos sem nenhuma página da Jandaira aberta (AD-26). Quem cuida disso é `pagePresence`, em `src/accounts/`:

- **Marca:** `jandaira-open-page`, no `localStorage`, guarda só a hora. Cada página aberta a grava a cada 10 segundos e ao ser deixada.
- **Trava `jandaira-open-page`:** cada página que conta como aberta a segura (Web Locks). Com outra página aberta, a marca vencida não fecha a conta.
- **Trava `jandaira-opening`:** põe em fila as abas restauradas juntas, e também a entrada feita enquanto a sessão antiga é encerrada.

Se a marca venceu e não há outra página aberta, a página encerra a sessão na API antes de qualquer outro pedido da conta. Se não consegue, age como sem conta e tenta de novo na próxima troca de página.

## Sair sem internet

"Sair" sempre fecha a conta na tela e no aparelho. Se a API não confirma, fica no `localStorage` a marca `jandaira-pending-sign-out` (`src/accounts/pendingSignOut.ts`), sempre com o mesmo valor: não tem prazo, hora, nem nada da pessoa ou da sessão. Ela é gravada no toque, antes do pedido, porque a página pode ser fechada durante "Saindo…".

- **Com a marca,** encerrar a sessão vem antes de qualquer pedido de dado da conta, em toda aba. A página pública aparece logo, e a página da conta leva a "Entrar".
- **Novas tentativas:** ao abrir ou trocar de página, quando a internet volta e a cada minuto (`usePendingSignOutRetry`). As duas últimas não esperam na fila: se outra aba já está encerrando ou entrando, ficam para o minuto seguinte.
- **A marca some** quando a API confirma o encerramento, ou uma entrada nova, que também encerra a sessão antiga. Os dois passam pela trava `jandaira-opening`: a resposta de um encerramento apaga o cookie e, depois de uma entrada, apagaria o da conta nova.
- **Recusa 403,** da proteção CSRF: não é saída pendente. A conta continua aberta, e o erro aparece no console.

Se a API não disse se há conta aberta, a sessão fica em `unavailable`, e o cabeçalho mostra "Entrar" e "Sair".

## O que uma tela nova precisa respeitar

- Só pede dado da conta com `session.status === 'open'`, de `useSession`. Antes disso, as marcas podem não ter sido conferidas.
- Abre a conta só por `enterAccount` e a fecha só por `signOut`, nunca chamando a API direto.
- Se é uma página da conta, entra em `ACCOUNT_PATHS`, em `src/components/Layout.tsx`.
- Diante de um 401, chama `refreshSession`: a conta passa a `closed`, e a tela leva a "Entrar", com "Entre de novo para continuar.". `signed-out` é só de quem saiu ou deu lugar a outra pessoa.
- Não segura outra trava nem guarda outro dado no aparelho.

Nos testes, `SimulatedApi.start` deixa uma marca recente no aparelho. Para testar sem ela, use `{ hasRecentMark: false }`.

## Listas

Toda lista do site pagina do mesmo jeito (AD-35). Uma tela nova não cria paginação própria: usa estas duas peças, que não conhecem contas nem usuários.

- `usePagedList(rules, load)`, em `src/lists/`, guarda a lista no endereço: `pagina`, `itens`, `ordem`, `busca` e o filtro da tela, só quando diferem do padrão. Valor não previsto vira o padrão, e página além da última vira a última, sem entrada nova no histórico. `rules` diz as ordens, com o valor de cada uma na API, e o filtro. `load` pede a página à API, e vale sempre a última resposta pedida. As duas precisam ser as mesmas entre dois desenhos da tela: ficam fora do componente ou em `useCallback`.
- `Pagination`, em `src/components/`, mostra "Itens por página", "Anterior", os números e "Próxima".

Digitar na busca espera meio segundo antes de pedir a lista. Ao trocar de página, a tela leva o foco ao título da lista; `src/pages/Users.tsx` é o modelo.

As páginas do administrador usam `AdministratorPage`, que trata a conta sem sessão ou sem o papel, também quando isso muda com a página aberta. Um 404 da API mostra a página "não encontrada". Quem tira o próprio papel em "Mudar papel" o perde na hora também na memória do site (`loseAdministration`, de `SessionProvider`), sem outro pedido, mesmo que já esteja em outra página.

Uma mensagem que aparece depois de trocar de página, como "Pronto" ao mudar um papel, fica na memória de uma rota-mãe (`RoleNoticeProvider`), e não no histórico do navegador, que guardaria o nome da pessoa no aparelho. O `Layout` leva o foco ao título da página nova, a não ser que ela já o tenha posto em outro lugar do conteúdo.

O que se busca pode ser nome ou e-mail: não vai ao título da aba nem a log. O Caddy deste repositório e o de `jandaira-infra` cortam do log tudo depois do `?`.

Dar ou tirar o papel de Administrador pede a senha de quem muda, com `PasswordField`, e não tem "Desfazer". A senha fica só no formulário: trocar de opção a apaga, e ela não vai ao endereço, ao histórico nem a mensagem de erro.

## Regras de acessibilidade

Uma violação da WCAG 2.2 AA reprova os testes. Toda página nova entra na lista de `tests/accessibility.spec.ts`.

O teste automático não encontra tudo. Antes de entregar uma jornada, confira também com teclado, leitor de tela e zoom de 200%.

- Nada depende só de cor, som ou voz.
- Ícone vem sempre com palavra. A exceção é o olho que mostra a senha: o nome dele vai ao leitor de tela e aparece com o mouse ou o teclado sobre ele.
- Botões e links têm pelo menos 44 px de altura.
- Movimento respeita a preferência do aparelho.

## Visual

A organização lembra o Padrão Digital de Governo. As cores, a fonte e o código são próprios. Não use marca, brasão, selos nem a barra do gov.br.

Fonte: Atkinson Hyperlegible Next, licença OFL.

## Licença

[Creative Commons Atribuição-CompartilhaIgual 4.0 Internacional (CC BY-SA 4.0)](LICENSE).
