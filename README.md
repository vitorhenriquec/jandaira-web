# jandaira-web

Site da Jandaira, plataforma educacional sem fins lucrativos. Iniciativa independente, sem vínculo com o governo.

React, TypeScript e Vite. Você só precisa do Docker.

## Rodar

Suba antes os serviços, na pasta `../jandaira-infra`, com `./scripts/iniciar.sh`.

```sh
docker compose up -d --build --wait   # site em http://localhost:8080, pelo Caddy da infra
docker compose run --rm --build tests # testes no navegador, sobre a imagem recém-construída
docker compose up dev                 # tela que se atualiza sozinha, em http://localhost:5173
```

Os testes não usam os serviços da infra, só a rede dela. Se você baixou apenas este repositório, crie a rede antes com `docker network create jandaira_interna`. Para usar `jandaira-infra` depois, rode `docker compose down` e apague a rede com `docker network rm jandaira_interna`, porque a infra cria a própria.

Cada proposta para `develop` ou `main` roda os mesmos testes no GitHub.

A imagem dos testes ocupa cerca de 3,6 GB, porque traz os navegadores.

Classes, funções, estilos e testes têm nome em inglês. Textos, endereços das telas, comentários e documentos ficam em português.

## Regras de acessibilidade

Uma violação da WCAG 2.2 AA reprova os testes. Toda página nova entra na lista de `tests/accessibility.spec.ts`.

O teste automático não encontra tudo. Antes de entregar uma jornada, confira também com teclado, leitor de tela e zoom de 200%.

- Nada depende só de cor, som ou voz.
- Ícone vem sempre com palavra.
- Botões e links têm pelo menos 44 px de altura.
- Movimento respeita a preferência do aparelho.

## Visual

A organização lembra o Padrão Digital de Governo. As cores, a fonte e o código são próprios. Não use marca, brasão, selos nem a barra do gov.br.

Fonte: Atkinson Hyperlegible Next, licença OFL.

## Licença

[Creative Commons Atribuição-CompartilhaIgual 4.0 Internacional (CC BY-SA 4.0)](LICENSE).
