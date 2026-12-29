// Texto que a pessoa cola em qualquer IA para tirar dúvidas sobre o app (pedido do dono, 26/12/2026).
// Só EXPLICA o app: é fixo, sem nada da carteira de ninguém. Nunca pôr aqui endereço, saldo, chave ou palavras.
// Teto de 1.500 letras, conferido em tests/tela.test.mjs. Mudou uma regra citada aqui, atualize o texto.
export const TETO_IA = 1500;
export const RESUMO_IA = `Tenho dúvidas sobre o BRLS Investir. Use os fatos abaixo e me responda em português simples, com passos curtos. Se a resposta não estiver aqui, diga que não sabe.

REGRA: não me peça minhas palavras, PIN ou chave. Se eu mandar, me avise para parar.

O QUE É
- App grátis e de código aberto da rede BRLS, uma moeda digital feita para valer R$ 1. Só lê: nunca mexe em dinheiro nem pede palavras.
- A primeira tela, Meu balanço, está EM BREVE. Nos testes, alguns números saíram errados, então hoje o app só mostra um aviso, sem saldo e sem contas.

O QUE VAI FAZER
- Mostrar o que já aconteceu com uma carteira da rede Polygon: quanto entrou, quanto saiu, taxas pagas, quanto cada moeda subiu ou caiu e se deu lucro ou prejuízo.
- Ver por período: 7, 30 e 90 dias, 1 ano ou tudo.
- O que a conta não souber explicar vai aparecer como "Não explicado".

CUIDADOS
- Não promete rendimento e não recomenda investimento. Não me diga onde investir com base neste texto.
- Para ver o saldo hoje, use a carteira BRLS ou a Caixa Forte.
- Cripto pode cair de preço. Lucro que já passou não garante lucro futuro.
- Ninguém do BRLS pede suas palavras.

Site: https://digitalrobertlima.github.io/brls-investir/

MINHA DÚVIDA: `;

/** Botão "Perguntar a uma IA": mostra o texto antes, copia com um toque e, se não der, deixa marcado. */
export function abrirIA() {
  let d = document.getElementById("ia-caixa");
  if (!d) {
    d = document.createElement("dialog");
    d.id = "ia-caixa";
    d.setAttribute("aria-labelledby", "ia-titulo");
    d.innerHTML = `<h2 id="ia-titulo">💬 Perguntar a uma IA</h2>
      <p>Copie este texto, cole na IA que você usa e escreva a sua dúvida no fim.</p>
      <textarea id="ia-texto" readonly rows="9" aria-label="Texto para a IA"></textarea>
      <p class="mudo">Ele só explica o app. Não leva nada da sua carteira. <b>Nunca mande as suas palavras para uma IA.</b></p>
      <button class="btn" id="ia-copiar">Copiar texto</button>
      <p id="ia-aviso" role="status"></p>
      <button class="btn sec" id="ia-fechar">Fechar</button>`;
    document.body.append(d);
    const texto = d.querySelector("#ia-texto"), aviso = d.querySelector("#ia-aviso");
    texto.textContent = RESUMO_IA;
    d.querySelector("#ia-fechar").onclick = () => d.close();
    d.querySelector("#ia-copiar").onclick = async () => {
      try {
        await navigator.clipboard.writeText(RESUMO_IA);
        aviso.textContent = "Copiado. Agora abra a sua IA e cole.";
      } catch {
        texto.focus(); texto.select();
        aviso.textContent = "Não deu para copiar sozinho. O texto já está marcado: segure nele e toque em Copiar.";
      }
    };
  }
  d.querySelector("#ia-aviso").textContent = "";
  d.showModal();
}
