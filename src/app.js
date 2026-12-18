// =====================================================================
// BRLS Investir — tela "Meu balanço".
// Mostra o que já aconteceu com o dinheiro da carteira: quanto entrou, quanto saiu, quanto foi de taxa,
// quanto cada moeda subiu ou caiu e se, no fim das contas, deu lucro ou prejuízo.
// Não promete rendimento (regra da rede BRLS). Só lê: nunca pede assinatura nem mexe em dinheiro.
// =====================================================================
// rede-ponte.js e rede-educada.js já foram carregados por inicio.js, nesta ordem.

import { MOEDAS, ORDEM, diaDe, montarOperacoes, criarPrecos, limparPicos, simular, resumir, furosDePol, blocosParaConferir, corrigirPol } from "./balanco.js";
import * as F from "./fontes.js";
import { desenharGrafico } from "./grafico.js";

const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const reais = (v, sinal = false) => {
  const s = Math.abs(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  if (!sinal) return v < 0 ? `− ${s}` : s;
  return Math.abs(v) < 0.005 ? s : `${v > 0 ? "+" : "−"} ${s}`;
};
const pct = (v) => (v === null || !Number.isFinite(v) ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toLocaleString("pt-BR", { maximumFractionDigits: 2, minimumFractionDigits: Math.abs(v) < 10 ? 2 : 1 })}%`);
const qtd = (v, tipo) => {
  const x = Math.abs(v);
  if (tipo === "BTC") return x.toLocaleString("pt-BR", { minimumFractionDigits: 8, maximumFractionDigits: 8 });
  return x.toLocaleString("pt-BR", { maximumFractionDigits: x >= 1000 ? 2 : x >= 1 ? 4 : 6 });
};
const curto = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const dataBr = (k) => new Date(`${k}T12:00:00Z`).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });
const tom = (v) => (v > 0.005 ? "sobe" : v < -0.005 ? "desce" : "");

const CHAVE = "brls-investir.v1.";
// "Em breve" (decisão do dono, 18/12/2026): o balanço ainda tem números errados. Não mostrar dado falso.
// O dono continua revisando com ?revisar=1 no endereço.
const EM_BREVE = true;
const REVISAR = new URLSearchParams(location.search).get("revisar") === "1";
const FECHADO = EM_BREVE && !REVISAR;
const PERIODOS = [[7, "7 dias"], [30, "30 dias"], [90, "90 dias"], [365, "1 ano"], [0, "Tudo"]];
const S = { conta: null, deCarteira: false, periodo: Number(localStorage.getItem(CHAVE + "periodo") ?? 30), dados: null, dias: null, ops: [], lendo: false };

// ---------------------------------------------------------------- conta
function contasGuardadas() { try { return JSON.parse(localStorage.getItem(CHAVE + "contas") || "[]"); } catch { return []; } }
function guardarConta(c) {
  const l = [c, ...contasGuardadas().filter((x) => x !== c)].slice(0, 8);
  try { localStorage.setItem(CHAVE + "contas", JSON.stringify(l)); } catch { /* sem espaço */ }
}
const valida = (c) => /^0x[0-9a-fA-F]{40}$/.test(String(c || "").trim());

// Dentro da Caixa Forte (ou da carteira BRLS) o app pede o endereço pela ponte BRLS; só leitura.
let pai = null;
if (window.parent !== window) {
  const ola = setInterval(() => window.parent.postMessage({ brls: 1, tipo: "ola" }, "*"), 1000);
  setTimeout(() => clearInterval(ola), 15_000);
  window.addEventListener("message", (ev) => {
    if (ev.source !== window.parent || ev.data?.brls !== 1) return;
    if (pai && ev.origin !== pai) return;
    const d = ev.data;
    if ((d.tipo === "ponte" || d.tipo === "conta") && valida(d.endereco)) {
      pai = ev.origin;
      clearInterval(ola);
      S.deCarteira = true;
      abrir(d.endereco.toLowerCase());
    }
  });
}

// ---------------------------------------------------------------- dados guardados no aparelho
// Só o que o cálculo usa (o explorador manda muito mais): cabe no aparelho mesmo com anos de histórico.
const enxugar = {
  tx: (t) => ({ hash: t.hash, timestamp: t.timestamp, block_number: t.block_number ?? t.block, status: t.status, method: t.method, value: t.value, fee: t.fee?.value ? { value: t.fee.value } : undefined, from: { hash: t.from?.hash, is_contract: t.from?.is_contract }, to: t.to ? { hash: t.to.hash, is_contract: t.to.is_contract } : null }),
  tr: (t) => ({ transaction_hash: t.transaction_hash, timestamp: t.timestamp, block_number: t.block_number, log_index: t.log_index, total: { value: t.total?.value }, token: { address_hash: t.token?.address_hash || t.token?.address, type: t.token?.type }, from: { hash: t.from?.hash, is_contract: t.from?.is_contract }, to: { hash: t.to?.hash, is_contract: t.to?.is_contract } }),
  in: (t) => ({ transaction_hash: t.transaction_hash, timestamp: t.timestamp, block_number: t.block_number, index: t.index, value: t.value, success: t.success, from: { hash: t.from?.hash }, to: { hash: t.to?.hash } }),
};
function lerGuardado(c) { try { return JSON.parse(localStorage.getItem(CHAVE + "dados." + c) || "null"); } catch { return null; } }
function guardar(c, d) {
  try { localStorage.setItem(CHAVE + "dados." + c, JSON.stringify(d)); } catch { /* aparelho cheio: só não guarda */ }
}

// ---------------------------------------------------------------- carregar
function progresso(txt) {
  const el = $("#progresso");
  if (!el) return;
  // Se algum servidor pediu para esperar (429/503), diz qual e por quanto tempo, em vez de parecer travado.
  const rec = Object.entries(globalThis.__redeEducada?.recuando?.() || {});
  el.textContent = rec.length && txt ? `${txt} (aguardando ${rec[0][0]} por ${rec[0][1]} s)` : txt;
}

async function carregar(c, forcar = false) {
  if (S.lendo) return;
  S.lendo = true;
  const g = (!forcar && lerGuardado(c)) || { txs: [], transferencias: [], internas: [], devolucoes: {}, polDia: {} };
  try {
    progresso("Conferindo os endereços do protocolo BRLS…");
    const imp = await F.lerImplantacao();
    const tokens = F.tokensConferidos(imp?.xBRL);
    const P = F.protocoloDe(imp);
    const h = await F.lerHistorico(c, g, progresso);
    const dados = {
      txs: h.txs.map(enxugar.tx), transferencias: h.transferencias.map(enxugar.tr), internas: h.internas.map(enxugar.in),
      devolucoes: { ...g.devolucoes }, polDia: { ...g.polDia }, polBloco: { ...(g.polBloco || {}) }, completo: h.completo, quando: Date.now(),
    };
    Object.assign(dados.devolucoes, await F.lerDevolucoesPol(c, dados.txs, dados.devolucoes, progresso));
    let ops = montarOperacoes({ carteira: c, txs: dados.txs, transferencias: dados.transferencias, internas: dados.internas, tokens, protocolo: P, devolucoesPol: dados.devolucoes });
    // POL de verdade no fim de cada dia com movimento (o de hoje vem com os saldos de agora)
    const hoje = diaDe(Date.now() / 1000);
    const ultimo = {};
    for (const o of ops) { const k = diaDe(o.unix); if (k < hoje && o.bloco > (ultimo[k] || 0)) ultimo[k] = o.bloco; }
    Object.assign(dados.polDia, await F.lerPolPorDia(c, ultimo, dados.polDia, progresso));
    // Dia em que o POL de verdade não bate com o histórico: lê o saldo antes e depois de cada operação
    // para pôr o POL que faltou na operação certa (em vez de virar "Ajustes", que contava como lucro)
    const furos = furosDePol(ops, dados.polDia, hoje);
    const blocos = blocosParaConferir(ops, furos);
    if (blocos.length) {
      Object.assign(dados.polBloco, await F.lerPolNosBlocos(c, blocos, dados.polBloco, progresso).catch(() => ({})));
      ops = corrigirPol(ops, furos, dados.polBloco, P, c);
    }
    guardar(c, dados);
    progresso("Lendo os saldos de hoje…");
    const [agoraSaldos, uni, precosHist, precosAgora] = await Promise.all([
      F.lerSaldosAgora(c, tokens, imp),
      F.lerUniswap(c, tokens).catch(() => ({ porTipo: null, posicoes: [], completo: false })),
      F.lerPrecosHistoricos(ops.length ? ops[0].unix : Date.now() / 1000 - 86400 * 30, progresso),
      F.lerPrecosAgora(),
    ]);
    // Sem o dólar e o POL de hoje a conta sairia errada (tudo valeria zero): melhor avisar do que mostrar um lucro falso.
    if (!(precosAgora.USD_BRL > 0) || !(precosAgora.POL > 0)) throw new Error("Os preços de hoje (dólar e POL) não chegaram. Sem eles a conta sairia errada.");
    for (const t of Object.keys(precosHist.usd)) limparPicos(precosHist.usd[t]);
    const preco = criarPrecos({ dolar: precosHist.dolar, usd: precosHist.usd, agora: precosAgora, hoje });
    const dias = simular({ operacoes: ops, preco, polNoFimDoDia: dados.polDia, agora: { ...agoraSaldos, uniswap: uni.porTipo, unix: Date.now() / 1000 } });
    S.dados = { ...dados, imp, agoraSaldos, uni, precosOk: precosHist.completo && precosAgora.USD_BRL > 0, polFaltando: Object.keys(ultimo).filter((k) => !Number.isFinite(dados.polDia[k])).length };
    S.dias = dias;
    S.ops = ops;
    desenhar();
  } catch (e) {
    console.error(e);
    $("#corpo").innerHTML = `<div class="cartao aviso"><p><b>Não deu para ler o histórico agora.</b></p><p class="mudo">${esc(e.message || e)}</p><p>Os serviços públicos às vezes ficam lentos. Tente de novo em alguns minutos.</p><button class="btn" data-acao="recarregar">Tentar de novo</button></div>`;
  } finally {
    S.lendo = false;
  }
}

// ---------------------------------------------------------------- telas
function telaEntrada() {
  const contas = contasGuardadas();
  $("#corpo").innerHTML = `
    <section class="cartao">
      <h2>De qual carteira?</h2>
      <p class="mudo">Cole o endereço de uma carteira da rede Polygon (começa com 0x). Só leitura: este app nunca mexe no seu dinheiro e não precisa das suas palavras.</p>
      <form id="form-conta" class="linha-form">
        <input id="campo-conta" inputmode="text" autocomplete="off" spellcheck="false" placeholder="0x…" aria-label="Endereço da carteira">
        <button class="btn">Ver balanço</button>
      </form>
      ${contas.length ? `<h3>Vistas antes</h3><div class="lista-contas">${contas.map((c) => `<button class="conta" data-conta="${esc(c)}">${esc(curto(c))}</button>`).join("")}</div>` : ""}
    </section>
    <p class="mudo pe">Dentro da Caixa Forte, o balanço abre sozinho com a sua carteira.</p>`;
}

function telaEmBreve() {
  $("#conta").hidden = true;
  $("#corpo").innerHTML = `
    <section class="cartao">
      <h2>Meu balanço: em breve</h2>
      <p>Esta tela vai mostrar o que aconteceu com o seu dinheiro: quanto entrou, quanto saiu, as taxas e quanto cada moeda subiu ou caiu.</p>
      <p><b>Por que ainda não?</b> Nos testes, alguns números saíram errados. Preferimos não mostrar nada a mostrar uma conta errada sobre o seu dinheiro.</p>
      <p class="mudo">O seu saldo de verdade continua na carteira BRLS e na Caixa Forte. Este app só lê; nunca mexe no seu dinheiro.</p>
      <p class="mudo">Sabe programar e quer ajudar? O código é aberto: github.com/digitalrobertlima/brls-investir</p>
    </section>`;
}

function abrir(c) {
  if (FECHADO) { telaEmBreve(); return; }
  S.conta = c;
  guardarConta(c);
  $("#conta").textContent = curto(c);
  $("#conta").hidden = false;
  $("#corpo").innerHTML = `<section class="cartao carregando"><div class="giro" aria-hidden="true"></div><p id="progresso">Começando…</p><p class="mudo">Na primeira vez demora um pouco: o app lê todo o histórico da carteira. Depois fica guardado neste aparelho.</p></section>`;
  carregar(c);
}

function detalheAjuste(r) {
  const itens = Object.entries(r.ajusteDet || {}).filter(([, v]) => Math.abs(v) > 0.005).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const dias = (r.ajusteDias || []).map((x) => `${esc(dataBr(x.dia))}: ${reais(x.valor, true)}`);
  if (!itens.length && !dias.length) return "";
  return `<br><br><b>De onde veio:</b> ${itens.map(([k, v]) => `${esc(k)} ${reais(v, true)}`).join(" · ") || "—"}${dias.length ? `<br><b>Dias com mais diferença:</b> ${dias.join(" · ")}` : ""}`;
}

function linhaPonte(rotulo, valor, explica, cls = "") {
  return `<details class="ponte-linha ${cls}"><summary><span>${rotulo}</span><b class="${tom(valor)}">${reais(valor, true)}</b></summary><p class="mudo">${explica}</p></details>`;
}

function desenhar() {
  const r = resumir(S.dias, S.periodo, S.ops);
  if (!r) return;
  const d = S.dados;
  const avisos = [];
  if (!d.completo) avisos.push("O explorador não entregou o histórico inteiro. Os números podem estar incompletos; toque em Atualizar mais tarde.");
  if (Math.abs(r.ajuste) > Math.max(1, Math.abs(r.entrou - r.saiu) * 0.2)) avisos.push(`Os Ajustes (${reais(r.ajuste, true)}) estão grandes: o histórico não viu de onde veio parte do dinheiro. O lucro mostrado pode estar errado até isso ser explicado. Toque em Ajustes para ver de onde veio.`);
  if (!d.precosOk) avisos.push("Parte dos preços não chegou. Alguns valores usam o preço mais próximo que deu para ler.");
  if (d.polFaltando) avisos.push(`Não deu para conferir o POL de ${d.polFaltando} dia(s); o gráfico desses dias é estimado.`);
  if (Math.abs(r.sobra) > Math.max(1, Math.abs(r.fim) * 0.01)) avisos.push(`Uma parte (${reais(r.sobra, true)}) não foi explicada pelo histórico: normalmente é um movimento que o explorador não mostrou.`);

  const moedas = ORDEM.filter((t) => r.porMoeda[t].qtd > 1e-9 || r.porMoeda[t].qtdInicio > 1e-9 || Math.abs(r.porMoeda[t].mov) > 1e-9);
  const taxaMedia = r.nOps ? r.taxaRede / r.nOps : 0;
  const temCofre = ORDEM.some((t) => (r.cofre[t] || 0) > 1e-9) || r.divida > 1e-9;
  const temUni = ORDEM.some((t) => (r.uniswap[t] || 0) > 1e-9);

  $("#corpo").innerHTML = `
    <nav class="periodos" aria-label="Período">${PERIODOS.map(([n, nome]) => `<button data-periodo="${n}" aria-pressed="${n === S.periodo}">${nome}</button>`).join("")}</nav>

    <section class="cedula" aria-label="Patrimônio">
      <p class="cedula-topo"><span>Patrimônio hoje</span><span>${esc(curto(S.conta))}</span></p>
      <p class="saldo">${reais(r.fim)}</p>
      <p class="resultado ${tom(r.resultado)}"><b>${r.resultado >= 0 ? "Lucro" : "Prejuízo"} de ${reais(Math.abs(r.resultado))}</b>${r.percentual !== null ? ` · ${pct(r.percentual)}` : ""} <span class="mudo">${S.periodo && r.dias >= S.periodo ? `em ${r.dias} dias` : `desde o começo (${r.dias} ${r.dias === 1 ? "dia" : "dias"})`}</span></p>
      <p class="mudo explica">Lucro ou prejuízo = quanto o patrimônio mudou, tirando o dinheiro que você pôs ou tirou.</p>
    </section>

    <section class="cartao">
      <h2>Patrimônio × dinheiro colocado</h2>
      <div id="grafico" class="grafico"></div>
      <p class="legenda"><span class="l-valor">Patrimônio</span><span class="l-colocado">O que você colocou (entradas − saídas)</span></p>
    </section>

    <section class="cartao">
      <h2>Como chegamos nesse número</h2>
      <div class="ponte">
        <div class="ponte-total"><span>Patrimônio em ${esc(dataBr(r.de))}</span><b>${reais(r.inicio)}</b></div>
        ${linhaPonte("Entrou", r.entrou, `Dinheiro que chegou de fora: recebido de pessoas, de trabalhos${r.trabalhoEntrou ? ` (${reais(r.trabalhoEntrou)})` : ""}${r.taxasCriador ? `, taxas da rede recebidas como criador (${reais(r.taxasCriador)})` : ""} e depósitos. Vale o preço do dia em que entrou.`)}
        ${linhaPonte("Saiu", -r.saiu, `Dinheiro enviado ou pago: transferências, trabalhos e compras${r.trabalhoSaiu ? ` (${reais(r.trabalhoSaiu)})` : ""}. O que está travado num trabalho em andamento conta como pago até voltar.`)}
        ${linhaPonte("Variação de preço", r.efeito, "As moedas que você tinha subiram ou caíram. O real (BRLS) não varia: só dólar, Bitcoin, Ether e POL mudam de preço.")}
        ${linhaPonte("Custo das trocas", -r.troca, "Taxa da Reserva BRLS (0,1%), taxa da Uniswap e diferença de preço em cada troca.")}
        ${linhaPonte("Taxas de rede", -r.taxaRede, `${qtd(r.taxaPol, "POL")} POL em ${r.nOps} operação(ões), em média ${reais(taxaMedia)} cada.${r.maisCara ? ` A mais cara: ${qtd(r.maisCara.taxaPol, "POL")} POL (${esc(r.maisCara.titulo)}).` : ""}`)}
        ${Math.abs(r.investir) > 0.005 || temUni ? linhaPonte("Resultado na Uniswap", r.investir, `O que a Uniswap devolveu ou guarda hoje a mais ou a menos do que você colocou (taxas recebidas e mudança de preço dentro da posição).${d.uni?.porTipo ? " Posições lidas direto da rede." : " Valor estimado: não deu para ler as posições agora."}`) : ""}
        ${Math.abs(r.ajuste) > 0.005 ? linhaPonte("Ajustes", r.ajuste, `Diferença entre o saldo de verdade na rede e o que o histórico explicou: POL que chegou por contratos, taxa de 0,5% do cofre${r.ajusteCofre ? ` (${reais(r.ajusteCofre, true)})` : ""} ou liquidação.${detalheAjuste(r)}`) : ""}
        ${Math.abs(r.sobra) > 0.01 ? linhaPonte("Não explicado", r.sobra, "Movimento que o histórico não mostrou. Se for grande, toque em Atualizar.", "fraco") : ""}
        <div class="ponte-total fim"><span>Patrimônio hoje</span><b>${reais(r.fim)}</b></div>
      </div>
    </section>

    <section>
      <h2 class="titulo-solto">Por moeda</h2>
      <div class="moedas">
        ${moedas.map((t) => {
          const m = r.porMoeda[t];
          return `<article class="moeda" style="--cor:${MOEDAS[t].cor}">
            <header><span class="selo">${esc(t === "BRL" ? "R$" : t === "USD" ? "US$" : t)}</span><div><h3>${esc(MOEDAS[t].nome)}</h3><small class="mudo">${esc(MOEDAS[t].simbolos)}</small></div></header>
            <p class="valor">${reais(m.valor)}</p>
            <p class="mudo">${qtd(m.qtd, t)} ${t === "BRL" ? "reais" : t}${m.qtdInicio !== m.qtd ? ` · eram ${qtd(m.qtdInicio, t)}` : ""}</p>
            ${t === "BRL" ? `<p class="mudo">1 BRLS = R$ 1, sempre.</p>` : `<p>Preço <b class="${tom(m.variacao)}">${pct(m.variacao)}</b> <span class="mudo">(${reais(m.precoInicio)} → ${reais(m.preco)})</span></p>
            <p>Efeito no seu patrimônio: <b class="${tom(m.efeito)}">${reais(m.efeito, true)}</b></p>`}
          </article>`;
        }).join("") || `<p class="mudo">Nenhuma moeda conferida nesta carteira.</p>`}
      </div>
      ${temCofre || temUni ? `<div class="cartao">
        ${temCofre ? `<p><b>🏦 No cofre cripto:</b> ${ORDEM.filter((t) => r.cofre[t] > 1e-9).map((t) => `${qtd(r.cofre[t], t)} ${t}`).join(" + ") || "sem garantia"}${r.divida > 1e-9 ? ` · dívida de ${reais(r.divida)} (já descontada do patrimônio)` : ""}</p>` : ""}
        ${temUni ? `<p><b>🦄 Na Uniswap${d.uni?.porTipo ? "" : " (estimado)"}:</b> ${ORDEM.filter((t) => r.uniswap[t] > 1e-9).map((t) => `${qtd(r.uniswap[t], t)} ${t === "BRL" ? "reais" : t}`).join(" + ")} ≈ <b>${reais(ORDEM.reduce((s2, t) => s2 + r.uniswap[t] * r.porMoeda[t].preco, 0))}</b></p>
        ${(d.uni?.posicoes || []).map((p) => `<p class="mudo">Posição nº ${p.id} · ${esc(p.par)} · ${p.naFaixa ? "dentro da faixa (recebendo taxas)" : "fora da faixa (parada)"}</p>`).join("")}
        <p class="mudo">Os cartões por moeda já somam o que está na Uniswap e no cofre.</p>` : ""}
      </div>` : ""}
    </section>

    <section class="cartao">
      <h2>Operações do período</h2>
      ${r.operacoes.length ? `<ul class="ops">${r.operacoes.slice(-40).reverse().map((o) => `<li><span>${esc(o.titulo)}<br><small class="mudo">${esc(new Date(o.unix * 1000).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }))}${o.minha ? ` · taxa ${qtd(o.taxaPol, "POL")} POL` : ""}</small></span>${o.hash ? `<a href="https://digitalrobertlima.github.io/xBRL/wallet/comprovante.html?rede=137&tx=${esc(o.hash)}" target="_blank" rel="noopener">comprovante</a>` : ""}</li>`).join("")}</ul>` : `<p class="mudo">Nenhuma operação neste período.</p>`}
    </section>

    ${avisos.length ? `<section class="cartao aviso">${avisos.map((a) => `<p>⚠️ ${esc(a)}</p>`).join("")}</section>` : ""}

    <p class="mudo pe">Isto mostra só o que já aconteceu. Ninguém promete rendimento. Preços: DefiLlama e PTAX do Banco Central; histórico: explorador Blockscout; saldos de hoje: direto da rede Polygon. Lido em ${esc(new Date(d.quando).toLocaleString("pt-BR"))}.</p>
    <div class="acoes"><button class="btn sec" data-acao="recarregar">↻ Atualizar</button>${S.deCarteira ? "" : `<button class="btn sec" data-acao="trocar">Ver outra carteira</button>`}</div>`;
  desenharGrafico($("#grafico"), r.serie);
}

// ---------------------------------------------------------------- ações
document.addEventListener("click", (ev) => {
  const p = ev.target.closest("[data-periodo]");
  if (p) { S.periodo = Number(p.dataset.periodo); try { localStorage.setItem(CHAVE + "periodo", String(S.periodo)); } catch { /* ok */ } desenhar(); return; }
  const c = ev.target.closest("[data-conta]");
  if (c) { abrir(c.dataset.conta); return; }
  const a = ev.target.closest("[data-acao]")?.dataset.acao;
  if (a === "recarregar" && S.conta) abrir(S.conta);
  if (a === "trocar") { S.conta = null; $("#conta").hidden = true; telaEntrada(); }
});
document.addEventListener("submit", (ev) => {
  if (ev.target.id !== "form-conta") return;
  ev.preventDefault();
  const v = $("#campo-conta").value.trim();
  if (!valida(v)) { $("#campo-conta").setCustomValidity("Endereço inválido: são 0x e mais 40 letras/números."); $("#campo-conta").reportValidity(); return; }
  abrir(v.toLowerCase());
});
document.addEventListener("input", (ev) => { if (ev.target.id === "campo-conta") ev.target.setCustomValidity(""); });

// Atualiza sozinho a cada 5 min com a tela aberta (rede educada: nunca menos de 20 s)
setInterval(() => { if (!FECHADO && !document.hidden && S.conta && S.dias && !S.lendo) carregar(S.conta); }, 300_000);

const daUrl = new URLSearchParams(location.search).get("conta");
if (FECHADO) telaEmBreve();
else if (valida(daUrl)) abrir(daUrl.toLowerCase());
else if (window.parent === window) telaEntrada();
else { telaEntrada(); progresso(""); }

// Para os testes
globalThis.__investir = { S, desenhar };
