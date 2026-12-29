# CLAUDE.md — brls-investir

App da rede BRLS (dono: Robert). As regras do ecossistema estão no `CLAUDE.md` do repositório **xBRL**; aqui valem estas, sem exceção:

1. **Sem promessa de rendimento** (decisão do dono, 24/11 e 02/12/2026). Nada de "% a.a.", "APY", "rende". O app mostra o passado: entrou, saiu, taxas, variação de preço, lucro ou prejuízo. Os testes conferem isso.
2. **Só leitura**, por enquanto. O app nunca pede as 12 palavras. Quando houver ações (liquidez na Uniswap), elas vão pela ponte BRLS (`eth_sendTransaction`), com aprovação de valor exato e confirmação deslizando na carteira.
3. **A conta do balanço sempre fecha**: início + entrou − saiu + variação de preço − custo das trocas − taxas de rede + Uniswap + ajustes = hoje. O que sobrar aparece como "Não explicado", nunca escondido. O cálculo fica em `src/balanco.js`, sem internet, com testes em `tests/balanco.test.mjs`.
4. **Sem servidor nosso.** Fontes públicas listadas no README. Todo pedido passa por `src/rede-educada.js` (cópia do xBRL: mudou lá, muda aqui). Atualização automática a cada 5 min ou mais.
5. **Endereços do protocolo** vêm do `deployments/137.json` publicado pelo xBRL, nunca escritos à mão.
6. **APK da Caixa Forte**: `src/rede-ponte.js` é o primeiro import, e `src/inicio.js` garante a ordem.
7. Identidade visual "Cédula viva" (tokens em `estilo.css`, iguais aos de `xBRL/wallet/estilo.css`). Português simples; todo texto vindo de fora passa por `esc()`.
8. Antes de publicar: `npm test` verde.
9. **Meu balanço: em breve** (decisão do dono, 18/12/2026): os números ainda têm erros, então o app mostra só o aviso, sem ler nada da internet. Para revisar, abra com `?revisar=1`. Só tire o "em breve" (`EM_BREVE` em `src/app.js`) com nova decisão do dono.

**Perguntar a uma IA** (pedido do dono, 26/12/2026): o texto de `src/resumo-ia.js` é fixo, tem no máximo 1.500 letras e nunca leva endereço, saldo, chave ou palavras. Mudou uma regra ou função citada ali, atualize o texto. Mudou uma tela, atualize a imagem em `docs/telas/` (só dados inventados).
