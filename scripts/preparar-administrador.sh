#!/bin/sh
# Prepara a conta administradora da jornada da Administração, na sua máquina: cria a conta pelo site, confirma o
# e-mail pelo link que chegou ao Mailpit e dá o papel com o comando de ../jandaira-back, como no servidor.
# Escreve só o e-mail na saída, para a jornada entrar com ele. Precisa do mesmo que a "journey".
set -eu

SITE=${JANDAIRA_ENDERECO_LOCAL:-https://jandaira.localhost:8443}
CAIXA=${JANDAIRA_CAIXA_LOCAL:-http://127.0.0.1:8025}
SENHA='Bola#73fim'
email="jornada-$(uuidgen | tr '[:upper:]' '[:lower:]')@jandaira.invalid"

enviar() { # caminho, corpo; devolve o código HTTP
    curl -sk -o /dev/null -w '%{http_code}' "$SITE$1" -H 'X-Jandaira-Request: 1' -H 'Content-Type: application/json' -d "$2"
}

# Em variáveis: o sh do macOS se perde com aspas dentro de $(...) entre aspas.
cadastro="{\"name\":\"Vitor\",\"email\":\"$email\",\"password\":\"$SENHA\"}"
resposta=$(enviar /api/v1/accounts "$cadastro")
[ "$resposta" = 201 ] || { echo "O site recusou o cadastro: $resposta." >&2; exit 1; }

# O link só vale depois de o worker marcar o envio, um pouco depois de a mensagem chegar ao Mailpit.
for _ in $(seq 60); do
    id=$(curl -s "$CAIXA/api/v1/search?query=to:%22$email%22" | sed -n 's/.*"ID":"\([^"]*\)".*/\1/p')
    codigo=$( [ -n "$id" ] && curl -s "$CAIXA/view/$id.txt" | sed -n 's/.*confirmar-email#\([^[:space:]]*\).*/\1/p' | head -1 || true)
    confirmacao="{\"code\":\"$codigo\"}"
    if [ -n "$codigo" ] && [ "$(enviar /api/v1/email-confirmation "$confirmacao")" = 204 ]; then
        confirmado=sim
        break
    fi
    sleep 1
done
[ "${confirmado:-}" = sim ] || { echo "O e-mail não foi confirmado em 60 s." >&2; exit 1; }

saida=$(cd "$(dirname "$0")/../../jandaira-back" &&
    docker compose run --rm -T api java -jar quarkus-run.jar grant-administrator "$email" 2>&1) ||
    { echo "O comando recusou:" >&2; echo "$saida" | tail -5 >&2; exit 1; }
case $saida in
    *"$email"*) echo "A saída do comando mostrou o e-mail." >&2; exit 1 ;;
    *"Pronto: a conta agora tem o papel de Administrador."*) ;;
    *) echo "O comando não deu o papel:" >&2; echo "$saida" | tail -5 >&2; exit 1 ;;
esac

echo "$email"
