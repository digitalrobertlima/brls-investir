// =====================================================================
// Balanço — o retrato honesto do que já aconteceu com o seu dinheiro.
// Não promete nada: só soma o passado, lido da blockchain, a preço de cada dia.
//
// A conta fecha sempre (é a mesma regra de um extrato de banco):
//   patrimônio no fim = patrimônio no início
//                     + o que entrou − o que saiu            (dinheiro que cruzou a porta)
//                     + variação de preço                    (as moedas que você tinha subiram ou caíram)
//                     − custo das trocas                      (taxa da Reserva, da Uniswap, diferença de preço)
//                     − taxas de rede                         (POL gasto em cada operação)
//                     + resultado de investir                 (Uniswap: o que voltou a mais ou a menos)
//                     ± ajustes                               (o que a rede mostra e o histórico não explicou)
// Este arquivo não busca nada na internet: recebe os dados prontos (fontes.js) e só calcula.
// =====================================================================

export const MOEDAS = {
  BRL: { nome: "Real", cor: "#3E7D66", simbolos: "BRLS, BRZ, BRLA, BRL1" },
  USD: { nome: "Dólar", cor: "#2775CA", simbolos: "USDC, USDT" },
  BTC: { nome: "Bitcoin", cor: "#F7931A", simbolos: "WBTC" },
  ETH: { nome: "Ether", cor: "#7B83C4", simbolos: "WETH" },
  POL: { nome: "POL", cor: "#8247E5", simbolos: "POL, WPOL" },
};
export const ORDEM = ["BRL", "USD", "BTC", "ETH", "POL"];

const DIA = 86_400;
export const diaDe = (unix) => new Date(unix * 1000).toISOString().slice(0, 10);
const unixDoDia = (k) => Date.parse(`${k}T00:00:00Z`) / 1000;
const proximoDia = (k) => diaDe(unixDoDia(k) + DIA);
const baixo = (x) => String(x || "").toLowerCase();
const zero = () => ({ BRL: 0, USD: 0, BTC: 0, ETH: 0, POL: 0 });

/**
 * Junta as três listas do explorador numa lista de operações, uma por transação.
 * @param {object} d { carteira, txs, transferencias, internas, tokens: {endereco → {simbolo, decimais, tipo}}, protocolo }
 * protocolo: { cofre, escrow, reserva, nfpm, wpol, roteadores: [] } (endereços em minúsculas)
 */
export function montarOperacoes(d) {
  const eu = baixo(d.carteira);
  const P = d.protocolo || {};
  const mapa = new Map();
  const op = (hash, ts, bloco) => {
    const h = baixo(hash);
    if (!mapa.has(h)) mapa.set(h, { hash: h, unix: Math.floor(Date.parse(ts) / 1000) || 0, bloco: Number(bloco) || 0, para: "", ok: true, minha: false, taxaPol: 0, itens: [], metodo: "" });
    const o = mapa.get(h);
    if (!o.bloco && bloco) o.bloco = Number(bloco);
    return o;
  };
  const unicos = (lista, chave) => { const v = new Set(); return (lista || []).filter((x) => { const k = chave(x); if (v.has(k)) return false; v.add(k); return true; }); };
  const wei = (v, casas = 18) => Number(BigInt(v || "0")) / 10 ** casas;

  for (const tx of unicos(d.txs, (t) => baixo(t.hash))) {
    const o = op(tx.hash, tx.timestamp, tx.block_number ?? tx.block);
    const de = baixo(tx.from?.hash), para = baixo(tx.to?.hash);
    o.para = para;
    o.ok = tx.status === "ok" || tx.status === undefined;
    o.metodo = tx.method || "";
    o.minha = de === eu;
    if (o.minha && tx.fee?.value) o.taxaPol += wei(tx.fee.value);
    if (!o.ok) continue;
    const v = tx.value ? wei(tx.value) : 0;
    if (v > 0 && para === eu && de !== eu) o.itens.push({ sim: "POL", tipo: "POL", nativo: true, qtd: v, dir: 1, outro: de, contrato: !!tx.from?.is_contract });
    else if (v > 0 && de === eu && para !== eu) o.itens.push({ sim: "POL", tipo: "POL", nativo: true, qtd: v, dir: -1, outro: para, contrato: !!tx.to?.is_contract });
  }
  for (const it of unicos(d.internas, (t) => `${baixo(t.transaction_hash)}:${t.index ?? ""}:${t.value}:${baixo(t.from?.hash)}:${baixo(t.to?.hash)}`)) {
    if (!it.transaction_hash || it.success === false) continue;
    const v = it.value ? wei(it.value) : 0;
    const de = baixo(it.from?.hash), para = baixo(it.to?.hash);
    if (!(v > 0) || para !== eu || de === eu) continue;
    op(it.transaction_hash, it.timestamp, it.block_number).itens.push({ sim: "POL", tipo: "POL", nativo: true, qtd: v, dir: 1, outro: de, contrato: true, interna: true });
  }
  for (const tr of unicos(d.transferencias, (t) => `${baixo(t.transaction_hash)}:${t.log_index ?? ""}:${baixo(t.token?.address_hash || t.token?.address)}:${t.total?.value}:${baixo(t.from?.hash)}:${baixo(t.to?.hash)}`)) {
    if (!tr.transaction_hash || (tr.token?.type && tr.token.type !== "ERC-20")) continue;
    const meta = d.tokens[baixo(tr.token?.address_hash || tr.token?.address)];
    if (!meta) continue; // moeda fora da lista conferida (lixo enviado de graça não entra na conta)
    const qtd = wei(tr.total?.value, meta.decimais);
    if (!(qtd > 0)) continue;
    const de = baixo(tr.from?.hash), para = baixo(tr.to?.hash);
    const o = op(tr.transaction_hash, tr.timestamp, tr.block_number);
    if (para === eu && de !== eu) o.itens.push({ sim: meta.simbolo, tipo: meta.tipo, qtd, dir: 1, outro: de, contrato: !!tr.from?.is_contract });
    else if (de === eu && para !== eu) o.itens.push({ sim: meta.simbolo, tipo: meta.tipo, qtd, dir: -1, outro: para, contrato: !!tr.to?.is_contract });
  }
  // POL que um contrato desembrulhou e mandou de volta (troca que paga em POL): não aparece no explorador.
  for (const [hash, extra] of Object.entries(d.devolucoesPol || {})) {
    const o = mapa.get(baixo(hash));
    if (!o) continue;
    if (extra.devolvido > 0) {
      const saida = o.itens.find((i) => i.nativo && i.dir < 0);
      if (saida) { saida.qtd -= extra.devolvido; if (saida.qtd <= 1e-12) o.itens.splice(o.itens.indexOf(saida), 1); }
    }
    if (extra.recebido > 0 && !o.itens.some((i) => i.nativo && i.dir > 0 && i.interna)) o.itens.push({ sim: "POL", tipo: "POL", nativo: true, qtd: extra.recebido, dir: 1, outro: o.para, contrato: true });
  }
  // Mesma moeda entrando e saindo na mesma operação vira um número só (ex.: resgate na Reserva em que o
  // criador da rede recebe de volta a metade da taxa): "Trocou BRLS por BRZ", não "BRLS por BRZ e BRLS".
  for (const o of mapa.values()) {
    o.contrapartes = [...new Set(o.itens.map((i) => i.outro))];
    juntar(o);
  }
  return [...mapa.values()].sort((a, b) => a.unix - b.unix || a.bloco - b.bloco).map((o) => classificar(o, P, eu));
}

/** A mesma moeda entrando e saindo numa operação vira um número só. */
function juntar(o) {
  const porSim = new Map();
  for (const i of o.itens) {
    const k = i.nativo ? "POL*" : i.sim;
    const a = porSim.get(k);
    if (!a) porSim.set(k, { ...i, liquido: i.dir * i.qtd });
    else { a.liquido += i.dir * i.qtd; if (i.interna) a.interna = true; }
  }
  o.itens = [...porSim.values()].filter((i) => Math.abs(i.liquido) > 1e-12).map(({ liquido, ...i }) => ({ ...i, qtd: Math.abs(liquido), dir: liquido > 0 ? 1 : -1 }));
  return o;
}

const polDaOp = (o) => (o.minha ? -o.taxaPol : 0) + o.itens.filter((i) => i.nativo).reduce((s, i) => s + i.dir * i.qtd, 0);

/**
 * Quanto o POL de verdade no fim de cada dia (lido da rede) difere do que o histórico explica, em POL.
 * Só dias antes de hoje (o de hoje é conferido com o saldo de agora).
 */
export function furosDePol(ops, polNoFimDoDia = {}, hoje = diaDe(Date.now() / 1000)) {
  const furos = {};
  let pol = 0;
  const dias = [...new Set(ops.map((o) => diaDe(o.unix)))].sort();
  for (const k of dias) {
    for (const o of ops) if (diaDe(o.unix) === k) pol += polDaOp(o);
    const real = polNoFimDoDia[k];
    if (k < hoje && Number.isFinite(real)) {
      if (Math.abs(real - pol) > 1e-6) furos[k] = real - pol;
      pol = real;
    }
  }
  return furos;
}

/** Blocos em que vale ler o saldo de POL (antes e depois de cada operação dos dias com furo). */
export function blocosParaConferir(ops, furos, minimo = 0.01) {
  const b = new Set();
  for (const o of ops) if (Math.abs(furos[diaDe(o.unix)] || 0) >= minimo && o.bloco > 0) { b.add(o.bloco - 1); b.add(o.bloco); }
  return [...b].sort((x, y) => x - y);
}

/**
 * Põe o POL que o explorador não mostrou na operação certa: compara o saldo de POL antes e depois do bloco
 * de cada operação. Ex.: POL devolvido por um contrato numa troca vira parte da troca (e não lucro).
 * O que sobrar no dia (POL que chegou num bloco sem operação conhecida) vira uma entrada: é dinheiro que
 * chegou de fora, não resultado.
 */
export function corrigirPol(ops, furos, saldoNoBloco = {}, P = {}, eu = "", minimo = 0.01) {
  const saida = ops.map((o) => ({ ...o, itens: o.itens.map((i) => ({ ...i })) }));
  const mudou = new Set();
  const extras = [];
  for (const [k, furo] of Object.entries(furos)) {
    if (Math.abs(furo) < minimo) continue;
    const doDia = saida.filter((o) => diaDe(o.unix) === k);
    if (!doDia.length) continue;
    let achado = 0;
    for (const b of [...new Set(doDia.map((o) => o.bloco))]) {
      const antes = saldoNoBloco[b - 1], depois = saldoNoBloco[b];
      if (!Number.isFinite(antes) || !Number.isFinite(depois)) continue;
      const doBloco = saida.filter((o) => o.bloco === b);
      const falta = depois - antes - doBloco.reduce((s, o) => s + polDaOp(o), 0);
      if (Math.abs(falta) < 1e-6) continue;
      const alvo = doBloco.find((o) => o.minha) || doBloco[0];
      alvo.itens.push({ sim: "POL", tipo: "POL", nativo: true, qtd: Math.abs(falta), dir: falta > 0 ? 1 : -1, outro: alvo.para, contrato: true, interna: true });
      juntar(alvo);
      mudou.add(alvo);
      achado += falta;
    }
    const resto = furo - achado;
    if (resto >= minimo) {
      const ult = doDia[doDia.length - 1];
      const o = classificar({ hash: "", unix: ult.unix + 1, bloco: ult.bloco, para: "", ok: true, metodo: "", minha: false, taxaPol: 0, contrapartes: [""], itens: [{ sim: "POL", tipo: "POL", nativo: true, qtd: resto, dir: 1, outro: "", contrato: false }] }, P, eu);
      extras.push({ ...o, titulo: "Recebeu POL (o explorador não mostrou a operação)", foraDoHistorico: true });
    }
  }
  return saida.map((o) => (mudou.has(o) ? classificar(o, P, eu) : o)).concat(extras).sort((a, b) => a.unix - b.unix || a.bloco - b.bloco);
}

/** Em que gaveta cada operação cai. Escrito para a pessoa: "Trocou BRZ por BRLS", "Pagou um trabalho". */
export function classificar(o, P = {}, eu = "") {
  const ent = o.itens.filter((i) => i.dir > 0), sai = o.itens.filter((i) => i.dir < 0);
  const nomes = (l) => [...new Set(l.map((i) => (i.sim === "WPOL" ? "POL" : i.sim)))].join(" e ");
  const com = (end) => !!end && (o.contrapartes || o.itens.map((i) => i.outro)).includes(end);
  let cat = "taxa", titulo = o.metodo ? "Operação sem movimento de moedas" : "Operação na rede";
  if (!o.ok) { cat = "taxa"; titulo = "Operação que falhou (só a taxa foi cobrada)"; }
  else if (P.cofre && (o.para === P.cofre || com(P.cofre))) { cat = "cofre"; titulo = "Cofre cripto"; }
  else if (P.nfpm && o.para === P.nfpm) { cat = "investir"; titulo = sai.length && !ent.length ? "Colocou na Uniswap" : ent.length && !sai.length ? "Tirou da Uniswap" : "Ajustou a posição na Uniswap"; }
  else if (P.wpol && o.para === P.wpol && ent.length + sai.length) { cat = "embrulho"; titulo = sai.some((i) => i.nativo) ? "Converteu POL em WPOL" : "Converteu WPOL em POL"; }
  else if (ent.length && sai.length) { cat = "troca"; titulo = `Trocou ${nomes(sai)} por ${nomes(ent)}`; if (P.reserva && o.para === P.reserva) titulo += " na Reserva"; }
  else if (ent.length && P.tesouro && eu === P.tesouro && o.para !== eu && [P.reserva, P.escrow, P.cofre].some((c) => c && com(c)) && ent.every((i) => i.sim === "BRLS")) {
    // A carteira do criador recebe metade das taxas do protocolo: é receita, e fica separada
    return { ...o, cat: "entrou", titulo: "Recebeu taxas da rede (criador)", taxaCriador: true, trabalho: false };
  }
  else if (ent.length) { cat = "entrou"; titulo = P.escrow && com(P.escrow) ? `Recebeu ${nomes(ent)} por um trabalho` : `Recebeu ${nomes(ent)}`; }
  else if (sai.length) { cat = "saiu"; titulo = P.escrow && com(P.escrow) ? `Pagou ${nomes(sai)} num trabalho ou compra` : `Enviou ${nomes(sai)}`; }
  else if (/approve/i.test(o.metodo)) { titulo = "Autorizou o uso de uma moeda"; }
  return { ...o, cat, titulo, trabalho: !!(P.escrow && com(P.escrow)) };
}

/** Preço de 1 unidade em reais, no dia. Procura até 10 dias para trás (fim de semana sem PTAX, buraco na fonte). */
export function criarPrecos({ dolar = {}, usd = {}, agora = {}, hoje = diaDe(Date.now() / 1000) }) {
  const voltar = (mapa, k, n = 10) => {
    if (mapa?.[k] > 0) return mapa[k];
    let t = unixDoDia(k);
    for (let i = 0; i < n; i++) { t -= DIA; const v = mapa?.[diaDe(t)]; if (v > 0) return v; }
    return 0;
  };
  const fx = (k) => (k >= hoje && agora.USD_BRL > 0 ? agora.USD_BRL : voltar(dolar, k) || agora.USD_BRL || 0);
  return function preco(tipo, k) {
    if (tipo === "BRL") return 1;
    const f = fx(k);
    if (tipo === "USD") return f;
    const u = k >= hoje && agora[tipo] > 0 ? agora[tipo] : voltar(usd[tipo], k) || agora[tipo] || 0;
    return u * f;
  };
}

/** Corrige preço errado da fonte (pico de um dia): compara com a mediana da semana em volta. */
export function limparPicos(porDia) {
  const ks = Object.keys(porDia).sort();
  const vs = ks.map((k) => porDia[k]);
  const mediana = (a) => { const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  ks.forEach((k, i) => {
    const v = vs[i];
    if (!(v > 0)) return;
    const jan = vs.slice(Math.max(0, i - 3), i + 4).filter((x) => x > 0);
    if (jan.length < 5) return;
    const m = mediana(jan);
    if (v > m * 1.4 || v < m / 1.4) porDia[k] = m;
  });
  return porDia;
}

/**
 * Refaz o patrimônio dia a dia e guarda, para cada dia, de onde veio cada real de diferença.
 * @param {object} d { operacoes, preco(tipo, dia), polNoFimDoDia: {dia → POL}, agora: { saldos: {tipo → qtd na carteira}, pol, cofre: {tipo → garantia}, divida, unix } }
 */
export function simular(d) {
  const ops = d.operacoes || [];
  const preco = d.preco;
  const hoje = diaDe(d.agora?.unix || Date.now() / 1000);
  const carteira = zero(), cofre = zero(), uniswap = zero();
  let pol = 0, divida = 0;
  const porDia = new Map();
  for (const o of ops) { const k = diaDe(o.unix); if (!porDia.has(k)) porDia.set(k, []); porDia.get(k).push(o); }
  const primeiro = ops.length ? diaDe(ops[0].unix) : hoje;
  const dias = [];
  let antes = null; // { qtd por tipo, precos por tipo, valor }

  const qtdTotal = () => { const q = zero(); for (const t of ORDEM) q[t] = Math.max(0, carteira[t]) + cofre[t] + uniswap[t]; q.POL += Math.max(0, pol); return q; };
  const valorDe = (q, k) => ORDEM.reduce((s, t) => s + q[t] * preco(t, k), 0) - divida;

  for (let k = primeiro; ; k = proximoDia(k)) {
    const ultimo = k >= hoje;
    const dia = { dia: k, entrou: 0, saiu: 0, troca: 0, taxaRede: 0, taxaPol: 0, nOps: 0, investir: 0, ajuste: 0, ajusteDet: {}, trabalhoEntrou: 0, trabalhoSaiu: 0, taxasCriador: 0, mov: zero(), preco: zero(), efeito: zero(), qtd: null, valor: 0, ops: [] };
    const p = (t) => preco(t, k);
    for (const t of ORDEM) dia.preco[t] = p(t);
    for (const o of porDia.get(k) || []) {
      dia.ops.push(o.hash);
      if (o.minha) { pol -= o.taxaPol; dia.taxaPol += o.taxaPol; dia.taxaRede += o.taxaPol * p("POL"); dia.nOps += 1; }
      let vEnt = 0, vSai = 0;
      for (const i of o.itens) {
        if (i.nativo) pol += i.dir * i.qtd; else carteira[i.tipo] += i.dir * i.qtd;
        const v = i.qtd * p(i.tipo);
        if (i.dir > 0) vEnt += v; else vSai += v;
      }
      if (o.cat === "entrou") { dia.entrou += vEnt; if (o.trabalho) dia.trabalhoEntrou += vEnt; if (o.taxaCriador) dia.taxasCriador += vEnt; for (const i of o.itens) dia.mov[i.tipo] += i.qtd; }
      else if (o.cat === "saiu") { dia.saiu += vSai; if (o.trabalho) dia.trabalhoSaiu += vSai; for (const i of o.itens) dia.mov[i.tipo] -= i.qtd; }
      else if (o.cat === "troca" || o.cat === "embrulho") dia.troca += vSai - vEnt;
      else if (o.cat === "cofre") {
        for (const i of o.itens) {
          if (i.tipo === "BRL") divida += i.dir * i.qtd; // BRLS emitido aumenta a dívida; BRLS pago diminui
          else cofre[i.tipo] -= i.dir * i.qtd; // garantia que sai da carteira entra no cofre (continua sua)
        }
      } else if (o.cat === "investir") {
        // Dentro da Uniswap as moedas viram umas nas outras: o que volta tira do "cesto" uma fração do valor.
        const cesto = ORDEM.reduce((s, t) => s + uniswap[t] * p(t), 0);
        for (const i of o.itens) if (i.dir < 0) uniswap[i.tipo] += i.qtd;
        const volta = o.itens.filter((i) => i.dir > 0).reduce((s, i) => s + i.qtd * p(i.tipo), 0);
        if (volta > 0 && cesto > 0) {
          const frac = volta / cesto >= 0.8 ? 1 : volta / cesto;
          const tirado = cesto * frac;
          for (const t of ORDEM) uniswap[t] *= 1 - frac;
          dia.investir += volta - tirado;
        } else if (volta > 0) dia.investir += volta; // taxa recebida sem posição conhecida
      }
    }
    // POL de verdade no fim do dia (lido da rede): o que o histórico não explicou vira ajuste
    const real = ultimo ? d.agora?.pol : d.polNoFimDoDia?.[k];
    if (Number.isFinite(real)) { const v = (real - pol) * p("POL"); dia.ajuste += v; dia.ajusteDet["POL na carteira"] = (dia.ajusteDet["POL na carteira"] || 0) + v; pol = real; }
    if (ultimo && d.agora) {
      // Hoje: vale o saldo de verdade de cada moeda, da garantia no cofre e da dívida
      for (const t of ORDEM) {
        const r = d.agora.saldos?.[t];
        if (Number.isFinite(r)) { const v = (r - carteira[t]) * p(t); dia.ajuste += v; dia.ajusteDet[`${t} na carteira`] = (dia.ajusteDet[`${t} na carteira`] || 0) + v; carteira[t] = r; }
        const rc = d.agora.cofre?.[t];
        if (Number.isFinite(rc)) { const v = (rc - cofre[t]) * p(t); dia.ajuste += v; dia.ajusteDet[`${t} no cofre`] = (dia.ajusteDet[`${t} no cofre`] || 0) + v; cofre[t] = rc; }
      }
      if (Number.isFinite(d.agora.divida)) { dia.ajuste -= d.agora.divida - divida; dia.ajusteDet["Dívida do cofre"] = -(d.agora.divida - divida); dia.ajusteCofre = -(d.agora.divida - divida); divida = d.agora.divida; }
      // Posições da Uniswap lidas na rede: a diferença para o que o histórico estimou é resultado de investir
      if (d.agora.uniswap) for (const t of ORDEM) { const r = d.agora.uniswap[t] || 0; dia.investir += (r - uniswap[t]) * p(t); uniswap[t] = r; }
    }
    const q = qtdTotal();
    dia.qtd = q;
    dia.valor = valorDe(q, k);
    if (antes) for (const t of ORDEM) dia.efeito[t] = antes.qtd[t] * (dia.preco[t] - antes.preco[t]);
    // O que sobra depois de explicar tudo (saldo negativo por histórico incompleto, por exemplo)
    const explicado = dia.entrou - dia.saiu - dia.troca - dia.taxaRede + dia.investir + dia.ajuste + ORDEM.reduce((s, t) => s + dia.efeito[t], 0);
    dia.sobra = dia.valor - (antes ? antes.valor : 0) - explicado;
    dia.cofre = { ...cofre }; dia.uniswap = { ...uniswap }; dia.divida = divida; dia.carteira = { ...carteira }; dia.pol = pol;
    dias.push(dia);
    antes = { qtd: q, preco: dia.preco, valor: dia.valor };
    if (ultimo || dias.length > 3000) break;
  }
  return dias;
}

/** Resume um período: últimos N dias (ou tudo, com n = 0). */
export function resumir(dias, n = 0, ops = []) {
  if (!dias.length) return null;
  const ini = n > 0 ? Math.max(0, dias.length - n) : 0;
  const base = ini > 0 ? dias[ini - 1] : null;
  const fim = dias[dias.length - 1];
  const soma = (campo) => dias.slice(ini).reduce((s, x) => s + (x[campo] || 0), 0);
  const r = {
    de: dias[ini].dia, ate: fim.dia, dias: dias.length - ini,
    inicio: base ? base.valor : 0, fim: fim.valor,
    entrou: soma("entrou"), saiu: soma("saiu"), troca: soma("troca"), taxaRede: soma("taxaRede"), taxaPol: soma("taxaPol"), nOps: soma("nOps"),
    investir: soma("investir"), ajuste: soma("ajuste"), sobra: soma("sobra"), ajusteCofre: soma("ajusteCofre"),
    trabalhoEntrou: soma("trabalhoEntrou"), trabalhoSaiu: soma("trabalhoSaiu"), taxasCriador: soma("taxasCriador"),
    porMoeda: {}, serie: [], cofre: fim.cofre, divida: fim.divida, uniswap: fim.uniswap,
  };
  // De onde veio cada real de "Ajustes": por tipo e pelos dias maiores (para achar o que o histórico não viu)
  r.ajusteDet = {};
  const diasAj = [];
  for (const x of dias.slice(ini)) {
    for (const [k, v] of Object.entries(x.ajusteDet || {})) r.ajusteDet[k] = (r.ajusteDet[k] || 0) + v;
    if (Math.abs(x.ajuste) > 0.005) diasAj.push({ dia: x.dia, valor: x.ajuste });
  }
  r.ajusteDias = diasAj.sort((a, b) => Math.abs(b.valor) - Math.abs(a.valor)).slice(0, 4);
  r.efeito = 0;
  for (const t of ORDEM) {
    const efeito = dias.slice(ini).reduce((s, x) => s + x.efeito[t], 0);
    const pIni = base ? base.preco[t] : dias[ini].preco[t];
    const pFim = fim.preco[t];
    const mov = dias.slice(ini).reduce((s, x) => s + x.mov[t], 0);
    r.porMoeda[t] = { qtdInicio: base ? base.qtd[t] : 0, qtd: fim.qtd[t], valor: fim.qtd[t] * pFim, precoInicio: pIni, preco: pFim, variacao: pIni > 0 ? (pFim / pIni - 1) * 100 : null, efeito, mov };
    r.efeito += efeito;
  }
  // Resultado = quanto o patrimônio mudou sem contar o dinheiro que você pôs ou tirou
  r.colocado = r.entrou - r.saiu;
  r.resultado = r.fim - r.inicio - r.colocado;
  const baseCalc = r.inicio + r.entrou;
  r.percentual = baseCalc > 0.01 ? (r.resultado / baseCalc) * 100 : null;
  let acum = r.inicio;
  for (let i = ini; i < dias.length; i++) {
    acum += dias[i].entrou - dias[i].saiu;
    r.serie.push({ dia: dias[i].dia, valor: dias[i].valor, colocado: acum });
  }
  // Taxas de rede: a operação mais cara do período
  const desde = unixDoDia(r.de);
  const minhas = ops.filter((o) => o.minha && o.unix >= desde);
  r.maisCara = minhas.reduce((m, o) => (!m || o.taxaPol > m.taxaPol ? o : m), null);
  r.operacoes = ops.filter((o) => o.unix >= desde);
  return r;
}
