// =====================================================================
// Fontes — de onde vêm os dados do balanço. Tudo público, sem cadastro, sem servidor nosso:
//   - Histórico da carteira: explorador Blockscout da Polygon (o mesmo que a Caixa Forte usa).
//   - Saldos de hoje, POL de cada dia e recibos: RPCs públicos da Polygon.
//   - Preços de cada dia: DefiLlama (POL, Ether, Bitcoin em dólar) e PTAX do Banco Central (dólar em real).
// Todo pedido passa pela rede educada (src/rede-educada.js): nada de martelar servidor.
// O que já foi lido fica guardado no aparelho; da próxima vez só busca o que é novo.
// =====================================================================

export const BLOCKSCOUT = "https://polygon.blockscout.com/api/v2";
export const RPCS = [
  "https://polygon.drpc.org", // guarda o histórico antigo (saldo de POL de cada dia)
  "https://rpc-mainnet.matic.quiknode.pro",
  "https://polygon.api.onfinality.io/public",
  "https://poly.api.pocket.network",
  "https://polygon-bor-rpc.publicnode.com",
];
export const IMPLANTACAO = "https://digitalrobertlima.github.io/xBRL/wallet/src/deployments/137.json";

export const WPOL = "0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270";
export const WETH = "0x7ceb23fd6bc0add59e62ac25578270cff1b9f619";
export const WBTC = "0x1bfd67037b42cf73acf2047067bd4f2c47d9bfd6";
export const NFPM = "0xc36442b4a4522e871399cd717abdd847ab11fe88"; // posições da Uniswap V3
const ROTEADORES = [
  "0x68b3465833fb72a70ecdf485e0e4c7bd8665fc45", // SwapRouter02
  "0xec7be89e9d109e7e3fec59c222cf297125fefda2", // Universal Router
  "0x643770e279d5d0733f21d6dc03a8efbabf3255b4",
  "0x1095692a6237d83c6a72f3f5efedb9a670c49223",
];

/** Moedas conferidas. Só estas entram na conta (moeda-lixo enviada de graça inflaria o patrimônio). */
export function tokensConferidos(xbrl) {
  const t = {
    [WPOL]: { simbolo: "WPOL", decimais: 18, tipo: "POL" },
    "0xc2132d05d31c914a87c6611c10748aeb04b58e8f": { simbolo: "USDT", decimais: 6, tipo: "USD" },
    "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359": { simbolo: "USDC", decimais: 6, tipo: "USD" },
    "0x2791bca1f2de4661ed88a30c99a7a9449aa84174": { simbolo: "USDC.e", decimais: 6, tipo: "USD" },
    "0x4ed141110f6eeeaba9a1df36d8c26f684d2475dc": { simbolo: "BRZ", decimais: 18, tipo: "BRL" },
    "0xe6a537a407488807f0bbeb0038b79004f19dddfb": { simbolo: "BRLA", decimais: 18, tipo: "BRL" },
    "0x5c067c80c00ecd2345b05e83a3e758ef799c40b5": { simbolo: "BRL1", decimais: 18, tipo: "BRL" },
    [WETH]: { simbolo: "WETH", decimais: 18, tipo: "ETH" },
    [WBTC]: { simbolo: "WBTC", decimais: 8, tipo: "BTC" },
  };
  t[(xbrl || "0x3f5fd15e3d5250ae6700bfd8f1adb6b74afca1d4").toLowerCase()] = { simbolo: "BRLS", decimais: 18, tipo: "BRL" };
  return t;
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

async function json(url, opcoes = {}, tentativas = 3) {
  let ultimo;
  for (let n = 0; n < tentativas; n++) {
    try {
      const r = await fetch(url, { ...opcoes, signal: AbortSignal.timeout(globalThis.BRLS_REDE_LENTA ? 45_000 : 20_000) });
      if (r.ok) return await r.json();
      ultimo = new Error(`${new URL(url).host} respondeu ${r.status}`);
    } catch (e) { ultimo = e; }
    await dormir(1_000 * 2 ** n);
  }
  throw ultimo;
}

/** Endereços do protocolo BRLS (gerados pelo deploy, nunca escritos à mão). */
export async function lerImplantacao() {
  try { return await json(IMPLANTACAO); } catch { return null; }
}

export function protocoloDe(imp) {
  const b = (x) => (x ? x.toLowerCase() : "");
  return { cofre: b(imp?.CofreCripto), escrow: b(imp?.EscrowTrabalho), reserva: b(imp?.ReservaBRL), tesouro: b(imp?.treasury), nfpm: NFPM, wpol: WPOL, roteadores: ROTEADORES };
}

/**
 * Lê as páginas do explorador, das mais novas para as mais velhas, até encontrar o que já estava guardado.
 * Devolve { itens, completo }.
 */
async function paginas(url, conhecidos, aviso, maxPaginas = 40) {
  const itens = [];
  let prox = null;
  for (let p = 0; p < maxPaginas; p++) {
    const u = new URL(url);
    if (prox) for (const [k, v] of Object.entries(prox)) u.searchParams.set(k, v);
    let j;
    try { j = await json(u.toString(), {}, 4); } catch (e) { if (p === 0) throw e; return { itens, completo: false }; }
    const lista = Array.isArray(j.items) ? j.items : [];
    let achou = false;
    for (const x of lista) { if (conhecidos?.(x)) achou = true; else itens.push(x); }
    aviso?.(itens.length);
    if (achou || !j.next_page_params) return { itens, completo: true };
    prox = j.next_page_params;
  }
  return { itens, completo: false };
}

/** Histórico completo da carteira, aproveitando o que ficou guardado no aparelho. */
export async function lerHistorico(carteira, guardado, aviso) {
  const eu = carteira.toLowerCase();
  const g = guardado || { txs: [], transferencias: [], internas: [] };
  const chaveTx = (t) => `t:${t.hash}`;
  const chaveTr = (t) => `r:${t.transaction_hash}:${t.log_index}:${t.total?.value}`;
  const chaveIn = (t) => `i:${t.transaction_hash}:${t.index}:${t.value}`;
  const ja = new Set([...g.txs.map(chaveTx), ...g.transferencias.map(chaveTr), ...g.internas.map(chaveIn)]);
  let n = { t: 0, r: 0, i: 0 };
  const falar = () => aviso?.(`Lendo o histórico: ${n.t + g.txs.length} operações, ${n.r + g.transferencias.length} movimentos de moedas…`);
  const [a, b, c] = await Promise.all([
    paginas(`${BLOCKSCOUT}/addresses/${eu}/transactions`, (x) => ja.has(chaveTx(x)), (q) => { n.t = q; falar(); }),
    paginas(`${BLOCKSCOUT}/addresses/${eu}/token-transfers?type=ERC-20`, (x) => ja.has(chaveTr(x)), (q) => { n.r = q; falar(); }),
    paginas(`${BLOCKSCOUT}/addresses/${eu}/internal-transactions`, (x) => ja.has(chaveIn(x)), (q) => { n.i = q; falar(); }, 15),
  ]);
  const pendente = (x) => x.status === null || x.result === "pending"; // ainda não confirmada: lê de novo depois
  return {
    txs: [...a.itens.filter((x) => !pendente(x)), ...g.txs],
    transferencias: [...b.itens, ...g.transferencias],
    internas: [...c.itens, ...g.internas],
    completo: a.completo && b.completo && c.completo,
  };
}

/** Vários pedidos JSON-RPC num só envio; tenta lotes menores e outros servidores quando um falha. */
// Servidor que recusou descansa e fica guardado no aparelho (abrir de novo não bate em quem já recusou):
// 401/403 (bloqueia a saída do Tor ou exige chave) 6 h; 413 num lote = não aceita lote grande, só lotes descansam 1 h.
const CHAVE_DESCANSO = "brls-investir.rpc.descanso";
const descanso = (() => { try { return JSON.parse(localStorage.getItem(CHAVE_DESCANSO) || "{}"); } catch { return {}; } })();
function rpcsDisponiveis(lote) {
  const agora = Date.now();
  const ok = RPCS.filter((u) => !(descanso[u] > agora) && !(lote && descanso[u + "|lote"] > agora));
  return ok.length ? ok : RPCS;
}
function descansarRpc(url, e, lote) {
  const m = String(e?.message || e);
  if (/respondeu (401|403)\b/.test(m)) descanso[url] = Date.now() + 6 * 3600_000;
  else if (lote && /respondeu 413\b/.test(m)) descanso[url + "|lote"] = Date.now() + 3600_000;
  else return;
  try { localStorage.setItem(CHAVE_DESCANSO, JSON.stringify(descanso)); } catch { /* ok */ }
}

export async function rpcLote(chamadas, aviso) {
  const saida = new Array(chamadas.length).fill(null);
  for (const tam of [20, 5, 1]) {
    const faltam = saida.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
    if (!faltam.length) break;
    for (let m = 0; m < faltam.length; m += tam) {
      const idx = faltam.slice(m, m + tam);
      const corpo = idx.map((ci, k) => ({ jsonrpc: "2.0", id: k, method: chamadas[ci][0], params: chamadas[ci][1] }));
      for (const url of rpcsDisponiveis(tam > 1)) {
        try {
          const j = await json(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(tam === 1 ? corpo[0] : corpo) }, 1);
          for (const x of Array.isArray(j) ? j : [j]) if (x && x.result !== undefined && x.result !== null && idx[x.id] !== undefined) saida[idx[x.id]] = x.result;
          if (idx.every((ci) => saida[ci] !== null)) break;
        } catch (e) { descansarRpc(url, e, tam > 1); }
      }
      aviso?.(Math.min(m + tam, faltam.length), faltam.length);
    }
  }
  return saida;
}

const T_DEPOSIT = "0xe1fffcc4923d04b559f4d29a8bfc6cda04eb5b0d3c460751c2402c5c5cc9109c";
const T_WITHDRAWAL = "0x7fcf532c15f0a6db0bd6d0e038bea71d30d808c7d98cb3bf7268a95bf5081b65";
const palavra = (hex) => Number(BigInt(hex || "0x0")) / 1e18;

/**
 * POL que volta de contratos da Uniswap/WPOL (desembrulhado) não aparece no explorador: sai dos recibos.
 * Devolve { hash → { recebido, devolvido } } só para as transações que precisam.
 */
export async function lerDevolucoesPol(carteira, txs, jaLidas = {}, aviso) {
  const eu = carteira.toLowerCase();
  const alvo = new Set([NFPM, WPOL, ...ROTEADORES]);
  const precisa = txs.filter((t) => t.status === "ok" && t.from?.hash?.toLowerCase() === eu && alvo.has(t.to?.hash?.toLowerCase()) && !/^approve$/i.test(t.method || "") && !jaLidas[t.hash.toLowerCase()]);
  if (!precisa.length) return {};
  const recibos = await rpcLote(precisa.map((t) => ["eth_getTransactionReceipt", [t.hash]]), (a, b) => aviso?.(`Conferindo POL devolvido por contratos: ${a} de ${b}…`));
  const out = {};
  precisa.forEach((t, i) => {
    const rc = recibos[i];
    if (!rc) return;
    const para = t.to.hash.toLowerCase();
    let embrulhado = 0, desembrulhado = 0;
    for (const lg of rc.logs || []) {
      if (lg.address?.toLowerCase() !== WPOL || !lg.topics || lg.topics.length < 2) continue;
      const quem = `0x${lg.topics[1].slice(26)}`.toLowerCase();
      if (quem !== (para === WPOL ? eu : para)) continue;
      if (lg.topics[0] === T_DEPOSIT) embrulhado += palavra(lg.data);
      if (lg.topics[0] === T_WITHDRAWAL) desembrulhado += palavra(lg.data);
    }
    const enviado = t.value ? Number(BigInt(t.value)) / 1e18 : 0;
    out[t.hash.toLowerCase()] = { recebido: desembrulhado, devolvido: enviado > 0 ? Math.max(0, enviado - embrulhado) : 0 };
  });
  return out;
}

/** Saldo real de POL no fim de cada dia com movimento (corrige o que o histórico não explicou). */
export async function lerPolPorDia(carteira, ultimoBlocoDoDia, jaLidos = {}, aviso) {
  const dias = Object.keys(ultimoBlocoDoDia).sort().slice(-400).filter((k) => !Number.isFinite(jaLidos[k]));
  if (!dias.length) return {};
  const r = await rpcLote(dias.map((k) => ["eth_getBalance", [carteira, `0x${ultimoBlocoDoDia[k].toString(16)}`]]), (a, b) => aviso?.(`Conferindo o POL de cada dia: ${a} de ${b}…`));
  const out = {};
  dias.forEach((k, i) => { if (r[i]) out[k] = palavra(r[i]); });
  return out;
}

/** Saldo de POL no fim de blocos escolhidos (antes e depois das operações de um dia que não fechou). */
export async function lerPolNosBlocos(carteira, blocos, jaLidos = {}, aviso) {
  const faltam = blocos.filter((b) => !Number.isFinite(jaLidos[b])).slice(-200);
  if (!faltam.length) return {};
  const r = await rpcLote(faltam.map((b) => ["eth_getBalance", [carteira, `0x${b.toString(16)}`]]), (a, n) => aviso?.(`Procurando de onde veio o POL: ${a} de ${n}…`));
  const out = {};
  faltam.forEach((b, i) => { if (r[i]) out[b] = palavra(r[i]); });
  return out;
}

const pad = (end) => end.toLowerCase().replace(/^0x/, "").padStart(64, "0");

/** Saldos de hoje, direto da rede: cada moeda, o POL, a garantia e a dívida no cofre. */
export async function lerSaldosAgora(carteira, tokens, imp) {
  const lista = Object.entries(tokens);
  const chamadas = lista.map(([end]) => ["eth_call", [{ to: end, data: "0x70a08231" + pad(carteira) }, "latest"]]);
  chamadas.push(["eth_getBalance", [carteira, "latest"]]);
  const criptos = (imp?.criptos || []).map((x) => x.toLowerCase());
  if (imp?.CofreCripto) criptos.forEach((_, i) => chamadas.push(["eth_call", [{ to: imp.CofreCripto, data: "0xee94f461" + i.toString(16).padStart(64, "0") + pad(carteira) }, "latest"]]));
  const r = await rpcLote(chamadas);
  const saldos = { BRL: 0, USD: 0, BTC: 0, ETH: 0, POL: 0 };
  const porSimbolo = {};
  let completo = true;
  lista.forEach(([, t], i) => {
    if (r[i] === null) { completo = false; return; }
    const q = Number(BigInt(r[i] === "0x" ? "0x0" : r[i])) / 10 ** t.decimais;
    saldos[t.tipo] += q;
    if (q > 0) porSimbolo[t.simbolo] = q;
  });
  const pol = r[lista.length] === null ? NaN : palavra(r[lista.length]);
  const cofre = { BRL: 0, USD: 0, BTC: 0, ETH: 0, POL: 0 };
  let divida = 0;
  let cofreOk = !!imp?.CofreCripto;
  criptos.forEach((end, i) => {
    const x = r[lista.length + 1 + i];
    if (!x || x.length < 130) { cofreOk = false; return; }
    const col = Number(BigInt("0x" + x.slice(2, 66))) / 1e18;
    const div = Number(BigInt("0x" + x.slice(66, 130))) / 1e18;
    cofre[tokens[end]?.tipo || "ETH"] += col;
    divida += div;
  });
  return { saldos: completo ? saldos : {}, porSimbolo, pol, cofre: cofreOk ? cofre : {}, divida: cofreOk ? divida : NaN, completo };
}

/** Preços de cada dia (dólar) e o dólar em reais (PTAX do Banco Central), desde o primeiro dia. */
export async function lerPrecosHistoricos(desdeUnix, aviso) {
  const dias = Math.min(1500, Math.max(10, Math.ceil((Date.now() / 1000 - desdeUnix) / 86400) + 3));
  const fim = new Date();
  const ini = new Date(fim.getTime() - dias * 86_400_000);
  const bcbData = (d) => `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}-${d.getFullYear()}`;
  const ptax = `https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoDolarPeriodo(dataInicial=@di,dataFinalCotacao=@df)?@di='${bcbData(ini)}'&@df='${bcbData(fim)}'&$format=json&$select=cotacaoVenda,dataHoraCotacao`;
  const llama = `https://coins.llama.fi/chart/polygon:${WPOL},polygon:${WETH},polygon:${WBTC}?start=${Math.floor(ini.getTime() / 1000)}&span=${dias + 1}&period=1d`;
  aviso?.("Buscando os preços de cada dia…");
  const [a, b] = await Promise.allSettled([json(ptax), json(llama)]);
  const dolar = {};
  if (a.status === "fulfilled") for (const l of a.value?.value || []) { const k = String(l.dataHoraCotacao || "").slice(0, 10); if (k && l.cotacaoVenda) dolar[k] = Number(l.cotacaoVenda); }
  const usd = { POL: {}, ETH: {}, BTC: {} };
  const tipoDe = { [WPOL]: "POL", [WETH]: "ETH", [WBTC]: "BTC" };
  if (b.status === "fulfilled") for (const [chave, v] of Object.entries(b.value?.coins || {})) {
    const t = tipoDe[chave.split(":")[1]?.toLowerCase()];
    if (!t) continue;
    for (const p of v.prices || []) usd[t][new Date(p.timestamp * 1000).toISOString().slice(0, 10)] = Number(p.price);
  }
  return { dolar, usd, completo: a.status === "fulfilled" && b.status === "fulfilled" };
}

/** Preço de agora: dólar em reais e POL/Ether/Bitcoin em dólar. */
export async function lerPrecosAgora() {
  const agora = {};
  const [a, b] = await Promise.allSettled([
    json("https://economia.awesomeapi.com.br/last/USD-BRL"),
    json(`https://coins.llama.fi/prices/current/polygon:${WPOL},polygon:${WETH},polygon:${WBTC}`),
  ]);
  if (a.status === "fulfilled") agora.USD_BRL = Number(a.value?.USDBRL?.bid) || 0;
  if (b.status === "fulfilled") {
    const c = b.value?.coins || {};
    agora.POL = Number(c[`polygon:${WPOL}`]?.price) || 0;
    agora.ETH = Number(c[`polygon:${WETH}`]?.price) || 0;
    agora.BTC = Number(c[`polygon:${WBTC}`]?.price) || 0;
  }
  // Reserva: o que faltou vem da Chainlink, direto da rede (funciona mesmo quando os sites de preço recusam o Tor)
  const faltam = Object.entries(CHAINLINK).filter(([k]) => !(agora[k] > 0));
  if (faltam.length) {
    const r = await rpcLote(faltam.map(([, end]) => ["eth_call", [{ to: end, data: "0xfeaf968c" }, "latest"]])).catch(() => []);
    faltam.forEach(([k], i) => {
      const hex = r[i];
      if (!hex || hex.length < 2 + 64 * 2) return;
      const v = Number(BigInt("0x" + hex.slice(66, 130))) / 1e8; // answer, 8 casas
      if (!(v > 0)) return;
      if (k === "USD_BRL") { if (v > 0.05 && v < 1) agora.USD_BRL = 1 / v; } // a Chainlink dá US$ por R$
      else agora[k] = v;
    });
    agora.daChainlink = faltam.map(([k]) => k).filter((k) => agora[k] > 0);
  }
  return agora;
}

// Chainlink na Polygon (US$, 8 casas). BRL/USD dá quantos dólares vale 1 real.
const CHAINLINK = {
  USD_BRL: "0xb90da3ff54c3ed09115abf6fba0ff4645586af2c",
  POL: "0xab594600376ec9fd91f8e885dadf0ce036862de0",
  ETH: "0xf9680d99d6c9589e2a93a78a04a279e509205945",
  BTC: "0xc907e116054ad103354f2d350fd2514433d57f6f",
};

const FABRICA = "0x1f98431c8ad98523631ae4a59f267346ea31f984"; // UniswapV3Factory
const palavraN = (hex, i) => BigInt("0x" + (hex.slice(2 + i * 64, 2 + (i + 1) * 64) || "0"));
const comSinal = (x) => (x >= 2n ** 255n ? x - 2n ** 256n : x);

/**
 * Posições abertas na Uniswap V3, lidas direto da rede: quanto de cada moeda está lá dentro agora
 * (mais as taxas já separadas para sacar). Devolve { porTipo: {tipo → qtd}, posicoes, completo }.
 */
export async function lerUniswap(carteira, tokens) {
  const vazio = { BRL: 0, USD: 0, BTC: 0, ETH: 0, POL: 0 };
  const [n] = await rpcLote([["eth_call", [{ to: NFPM, data: "0x70a08231" + pad(carteira) }, "latest"]]]);
  if (n === null) return { porTipo: null, posicoes: [], completo: false };
  const total = Math.min(30, Number(BigInt(n === "0x" ? "0x0" : n)));
  if (!total) return { porTipo: vazio, posicoes: [], completo: true };
  const ids = await rpcLote(Array.from({ length: total }, (_, i) => ["eth_call", [{ to: NFPM, data: "0x2f745c59" + pad(carteira) + i.toString(16).padStart(64, "0") }, "latest"]]));
  if (ids.some((x) => x === null)) return { porTipo: null, posicoes: [], completo: false };
  const pos = await rpcLote(ids.map((id) => ["eth_call", [{ to: NFPM, data: "0x99fbab88" + id.slice(2).padStart(64, "0") }, "latest"]]));
  if (pos.some((x) => x === null)) return { porTipo: null, posicoes: [], completo: false };
  const lidas = pos.map((h, i) => ({
    id: Number(BigInt(ids[i])),
    token0: "0x" + h.slice(2 + 2 * 64 + 24, 2 + 3 * 64), token1: "0x" + h.slice(2 + 3 * 64 + 24, 2 + 4 * 64),
    taxa: Number(palavraN(h, 4)), baixo: Number(comSinal(palavraN(h, 5))), alto: Number(comSinal(palavraN(h, 6))),
    liquidez: palavraN(h, 7), devido0: palavraN(h, 10), devido1: palavraN(h, 11),
  })).filter((p) => p.liquidez > 0n || p.devido0 > 0n || p.devido1 > 0n);
  const pools = await rpcLote(lidas.map((p) => ["eth_call", [{ to: FABRICA, data: "0x1698ee82" + pad(p.token0) + pad(p.token1) + p.taxa.toString(16).padStart(64, "0") }, "latest"]]));
  const slots = await rpcLote(pools.map((pl) => ["eth_call", [{ to: "0x" + (pl || "0x").slice(-40), data: "0x3850c7bd" }, "latest"]]));
  const porTipo = { ...vazio };
  const posicoes = [];
  let completo = true;
  lidas.forEach((p, i) => {
    if (!slots[i] || slots[i].length < 66) { completo = false; return; }
    const sP = Number(palavraN(slots[i], 0)) / 2 ** 96;
    const sA = Math.sqrt(1.0001 ** p.baixo), sB = Math.sqrt(1.0001 ** p.alto);
    const L = Number(p.liquidez);
    let a0 = 0, a1 = 0;
    if (sP <= sA) a0 = (L * (sB - sA)) / (sA * sB);
    else if (sP < sB) { a0 = (L * (sB - sP)) / (sP * sB); a1 = L * (sP - sA); }
    else a1 = L * (sB - sA);
    const t0 = tokens[p.token0.toLowerCase()], t1 = tokens[p.token1.toLowerCase()];
    const q0 = t0 ? (a0 + Number(p.devido0)) / 10 ** t0.decimais : 0;
    const q1 = t1 ? (a1 + Number(p.devido1)) / 10 ** t1.decimais : 0;
    if (t0) porTipo[t0.tipo] += q0;
    if (t1) porTipo[t1.tipo] += q1;
    posicoes.push({ id: p.id, par: `${t0?.simbolo || "?"}/${t1?.simbolo || "?"}`, q0, q1, s0: t0?.simbolo, s1: t1?.simbolo, naFaixa: sP > sA && sP < sB, conferida: !!(t0 && t1) });
  });
  return { porTipo: completo ? porTipo : null, posicoes, completo };
}
