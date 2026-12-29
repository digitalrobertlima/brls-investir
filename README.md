# BRLS Investir

App da rede **BRLS — Real Soberano** para acompanhar o seu dinheiro com honestidade.

**Primeira tela: Meu balanço.** Para qualquer carteira da Polygon:

- patrimônio de hoje (moedas, POL, garantia no cofre BRLS, menos a dívida do cofre);
- lucro ou prejuízo em 7, 30 e 90 dias, 1 ano ou desde o começo, sem contar o dinheiro que você colocou ou tirou;
- **como chegamos nesse número**: o que entrou, o que saiu, a variação de preço, o custo das trocas, as taxas de rede e os ajustes. A conta sempre fecha;
- por moeda (Real, Dólar, Bitcoin, Ether, POL): quanto você tinha, quanto tem, quanto o preço mudou e o efeito disso no seu patrimônio;
- gráfico do patrimônio contra o dinheiro colocado: a distância entre as duas linhas é o lucro ou o prejuízo;
- cada operação com título em português e o link do comprovante.

**Só leitura.** O app nunca pede as 12 palavras, nunca pede assinatura e nunca mexe em dinheiro. Dentro da Caixa Forte, ele recebe o endereço pela ponte BRLS. No navegador, você cola o endereço.

**Sem promessa de rendimento.** O app mostra só o que já aconteceu. Nada de "rende X% ao ano".

## Telas

Computador, tablet e celular. Hoje o app mostra só o aviso de "em breve".

![Tela Meu balanço, em breve](docs/telas/investir.webp)

### Perguntar a uma IA

O botão **💬 Perguntar a uma IA como funciona** mostra um texto de até 1.500 letras para colar em qualquer IA e tirar dúvidas. Ele é fixo e só explica o app: não leva endereço, saldo, chave nem palavras. O texto mora em `src/resumo-ia.js`; mudou uma regra citada ali, atualize-o.

![Caixa com o texto para a IA, no computador, no tablet e no celular](docs/telas/investir-ia.webp)

## De onde vêm os dados

| O quê | Fonte |
| --- | --- |
| Histórico da carteira | Explorador [Blockscout da Polygon](https://polygon.blockscout.com) |
| Saldos de hoje, POL de cada dia, recibos | RPCs públicos da Polygon |
| Preço de POL, Ether e Bitcoin em dólar, por dia | [DefiLlama](https://defillama.com) |
| Dólar em reais, por dia | PTAX do Banco Central |
| Dólar em reais agora | AwesomeAPI |
| Endereços do protocolo BRLS | `deployments/137.json` publicado pelo [xBRL](https://github.com/digitalrobertlima/xBRL) |

Todo pedido passa pela **rede educada** (`src/rede-educada.js`, o mesmo arquivo do xBRL), com limite por servidor e resposta guardada. O histórico já lido fica no aparelho, e da próxima vez o app só busca o que é novo.

## Rodar e testar

```bash
python3 -m http.server 8080      # abrir http://127.0.0.1:8080/?conta=0x...
npm install && npx playwright install chromium
npm test                         # cálculo (sem internet) + tela no navegador com a rede simulada
```

## Próximos passos

1. Posições na Uniswap lidas direto da rede: hoje o valor é estimado pelo histórico.
2. Liquidez de um lado só e faixa em porcentagem (ex.: +1% / −1%), com a mesma regra de honestidade: mostrar o que aconteceu, nunca prometer.
3. Várias contas somadas num balanço só.

Licença MIT.
