// Diagnóstico temporário: refaz o balanço da carteira com dados reais e mostra de onde vêm os Ajustes.
import * as F from "../src/fontes.js";
import { montarOperacoes, simular, resumir, criarPrecos, limparPicos, diaDe } from "../src/balanco.js";
const c = (process.argv[2] || "0x2F8Fe2689411Bb336301AD4f2DC4077D433F43d1").toLowerCase();
const log = (...a) => console.log(...a);
const imp = await F.lerImplantacao();
const tokens = F.tokensConferidos(imp?.xBRL);
const P = F.protocoloDe(imp);
log("protocolo", JSON.stringify(P));
const h = await F.lerHistorico(c, null, () => {});
log("historico", h.txs.length, h.transferencias.length, h.internas.length, "completo", h.completo);
const dev = await F.lerDevolucoesPol(c, h.txs, {}, () => {});
const ops = montarOperacoes({ carteira: c, txs: h.txs, transferencias: h.transferencias, internas: h.internas, tokens, protocolo: P, devolucoesPol: dev });
const hoje = diaDe(Date.now() / 1000);
const ult = {};
for (const o of ops) { const k = diaDe(o.unix); if (k < hoje && o.bloco > (ult[k] || 0)) ult[k] = o.bloco; }
const polDia = await F.lerPolPorDia(c, ult, {}, () => {});
const [ag, uni, ph, pa] = await Promise.all([F.lerSaldosAgora(c, tokens, imp), F.lerUniswap(c, tokens), F.lerPrecosHistoricos(ops[0].unix), F.lerPrecosAgora()]);
for (const t of Object.keys(ph.usd)) limparPicos(ph.usd[t]);
const preco = criarPrecos({ dolar: ph.dolar, usd: ph.usd, agora: pa, hoje });
const dias = simular({ operacoes: ops, preco, polNoFimDoDia: polDia, agora: { ...ag, uniswap: uni.porTipo, unix: Date.now() / 1000 } });
const r = resumir(dias, 0, ops);
log("agora", JSON.stringify({ saldos: ag.saldos, porSimbolo: ag.porSimbolo, pol: ag.pol, cofre: ag.cofre, divida: ag.divida }));
log("uniswap", JSON.stringify(uni));
log("precosAgora", JSON.stringify(pa));
log("resumo", JSON.stringify({ entrou: r.entrou, saiu: r.saiu, troca: r.troca, taxa: r.taxaRede, investir: r.investir, ajuste: r.ajuste, sobra: r.sobra, efeito: r.efeito, fim: r.fim, ajusteDet: r.ajusteDet, ajusteDias: r.ajusteDias }));
const f = (x) => (Math.abs(x) < 1e-9 ? 0 : +x.toFixed(4));
for (const d of dias) {
  if (!d.ops.length && Math.abs(d.ajuste) < 0.01) continue;
  log(`\n== ${d.dia} entrou ${f(d.entrou)} saiu ${f(d.saiu)} troca ${f(d.troca)} invest ${f(d.investir)} AJUSTE ${f(d.ajuste)} ${JSON.stringify(d.ajusteDet)} sobra ${f(d.sobra)} pol ${f(d.pol)} polReal ${polDia[d.dia] ?? "-"} cart ${JSON.stringify(Object.fromEntries(Object.entries(d.carteira).map(([k, v]) => [k, f(v)])))} uni ${JSON.stringify(Object.fromEntries(Object.entries(d.uniswap).map(([k, v]) => [k, f(v)])))} precoPOL ${f(d.preco.POL)}`);
  for (const hsh of d.ops) {
    const o = ops.find((x) => x.hash === hsh);
    log(`  ${new Date(o.unix * 1000).toISOString().slice(11, 19)} ${o.hash.slice(0, 12)} ${o.cat} "${o.titulo}" para=${o.para.slice(0, 10)} metodo=${o.metodo} minha=${o.minha} taxa=${f(o.taxaPol)} ${o.itens.map((i) => `${i.dir > 0 ? "+" : "-"}${f(i.qtd)} ${i.sim}${i.interna ? "(int)" : ""} ${i.outro?.slice(0, 10)}`).join(" | ")}`);
  }
}
log("\nINTERNAS");
for (const i of h.internas) log(i.transaction_hash?.slice(0, 12), i.timestamp, i.type, i.from?.hash?.slice(0, 10), "->", i.to?.hash?.slice(0, 10), Number(BigInt(i.value || "0")) / 1e18, i.success);
