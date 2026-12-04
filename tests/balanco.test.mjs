// Testes do cálculo do balanço (sem internet): uma carteira de mentira com cada tipo de operação.
// A regra principal: a conta sempre fecha (início + entradas − saídas + preço − trocas − taxas + ajustes = hoje).
import { montarOperacoes, criarPrecos, simular, resumir, limparPicos, diaDe, furosDePol, blocosParaConferir, corrigirPol } from "../src/balanco.js";

let falhas = 0, total = 0;
const ok = (nome, cond, extra = "") => { total++; if (cond) console.log(`PASS  ${nome}`); else { falhas++; console.log(`FAIL  ${nome} ${extra}`); } };
const perto = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;

const EU = "0x00000000000000000000000000000000000000aa";
const P = "0x00000000000000000000000000000000000000bb"; // uma pessoa
const ZERO = "0x0000000000000000000000000000000000000000";
const PROT = { cofre: "0x00000000000000000000000000000000000000c0", escrow: "0x00000000000000000000000000000000000000e5", reserva: "0x00000000000000000000000000000000000000f0", nfpm: "0xc36442b4a4522e871399cd717abdd847ab11fe88", wpol: "0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270" };
const BRZ = "0x4ed141110f6eeeaba9a1df36d8c26f684d2475dc", BRLS = "0x3f5fd15e3d5250ae6700bfd8f1adb6b74afca1d4", WETH = "0x7ceb23fd6bc0add59e62ac25578270cff1b9f619";
const TOKENS = { [BRZ]: { simbolo: "BRZ", decimais: 18, tipo: "BRL" }, [BRLS]: { simbolo: "BRLS", decimais: 18, tipo: "BRL" }, [WETH]: { simbolo: "WETH", decimais: 18, tipo: "ETH" } };
const wei = (x) => (BigInt(Math.round(x * 1e6)) * 10n ** 12n).toString();

const hoje = new Date();
hoje.setUTCHours(12, 0, 0, 0);
const diaAtras = (n) => new Date(hoje.getTime() - n * 86_400_000).toISOString();
let n = 0;
const txs = [], trs = [];
function tx({ quando, de = EU, para, valor = 0, taxa = 0.01, metodo = "" }) {
  const hash = "0x" + (++n).toString(16).padStart(64, "0");
  txs.push({ hash, timestamp: quando, block_number: 1000 + n, status: "ok", method: metodo, value: wei(valor), fee: { value: wei(de === EU ? taxa : 0) }, from: { hash: de }, to: { hash: para, is_contract: para !== P && para !== EU } });
  return hash;
}
function tr(hash, quando, token, de, para, qtd) {
  trs.push({ transaction_hash: hash, timestamp: quando, block_number: 1000, log_index: trs.length, total: { value: wei(qtd) }, token: { address_hash: token, type: "ERC-20" }, from: { hash: de, is_contract: de !== P && de !== EU && de !== ZERO }, to: { hash: para, is_contract: para !== P && para !== EU } });
}

// Dia 6 atrás: recebe 2 POL e 100 BRZ de uma pessoa
tx({ quando: diaAtras(6), de: P, para: EU, valor: 2 });
const h1 = tx({ quando: diaAtras(6), de: P, para: BRZ });
tr(h1, diaAtras(6), BRZ, P, EU, 100);
// Dia 5: troca 100 BRZ por 99,9 BRLS na Reserva
const h2 = tx({ quando: diaAtras(5), para: PROT.reserva });
tr(h2, diaAtras(5), BRZ, EU, PROT.reserva, 100);
tr(h2, diaAtras(5), BRLS, ZERO, EU, 99.9);
// Dia 4: recebe 0,01 WETH
const h3 = tx({ quando: diaAtras(4), de: P, para: WETH });
tr(h3, diaAtras(4), WETH, P, EU, 0.01);
// Dia 3: põe o WETH no cofre e emite 10 BRLS
const h4 = tx({ quando: diaAtras(3), para: PROT.cofre });
tr(h4, diaAtras(3), WETH, EU, PROT.cofre, 0.01);
const h5 = tx({ quando: diaAtras(3), para: PROT.cofre });
tr(h5, diaAtras(3), BRLS, ZERO, EU, 10);
// Dia 2: paga 20 BRLS num trabalho
const h6 = tx({ quando: diaAtras(2), para: PROT.escrow });
tr(h6, diaAtras(2), BRLS, EU, PROT.escrow, 20);
// Dia 1: recebe 5 BRLS de um trabalho (quem liberou foi o cliente)
const h7 = tx({ quando: diaAtras(1), de: P, para: PROT.escrow });
tr(h7, diaAtras(1), BRLS, PROT.escrow, EU, 5);
// Uma aprovação (só taxa)
tx({ quando: diaAtras(1), para: BRLS, metodo: "approve" });

const ops = montarOperacoes({ carteira: EU, txs, transferencias: trs, internas: [], tokens: TOKENS, protocolo: PROT });
const cats = Object.fromEntries(ops.map((o) => [o.hash, o.cat]));
ok("recebimento de pessoa = entrou", cats[h1] === "entrou");
ok("troca na Reserva = troca", cats[h2] === "troca" && /Reserva/.test(ops.find((o) => o.hash === h2).titulo));
ok("cofre = cofre (não é entrada nem saída)", cats[h4] === "cofre" && cats[h5] === "cofre");
ok("pagamento de trabalho = saiu (trabalho)", cats[h6] === "saiu" && ops.find((o) => o.hash === h6).trabalho);
ok("recebimento de trabalho = entrou (trabalho)", cats[h7] === "entrou" && ops.find((o) => o.hash === h7).trabalho);
ok("aprovação = só taxa", ops.some((o) => o.cat === "taxa" && /Autorizou/.test(o.titulo)));

// Preços: ETH sobe de US$ 3.000 para US$ 3.300; POL fixo em US$ 0,20; dólar fixo em R$ 5,50
const usd = { ETH: {}, POL: {}, BTC: {} }, dolar = {};
for (let i = 8; i >= 0; i--) {
  const k = diaAtras(i).slice(0, 10);
  usd.ETH[k] = 3000 + (8 - i) * 37.5;
  usd.POL[k] = 0.2;
  dolar[k] = 5.5;
}
const preco = criarPrecos({ dolar, usd, agora: { USD_BRL: 5.5, ETH: 3300, POL: 0.2 }, hoje: diaDe(hoje.getTime() / 1000) });
const minhasTaxas = ops.filter((o) => o.minha).reduce((s, o) => s + o.taxaPol, 0);
const agora = { saldos: { BRL: 94.9, USD: 0, BTC: 0, ETH: 0, POL: 0 }, pol: 2 - minhasTaxas, cofre: { BRL: 0, USD: 0, BTC: 0, ETH: 0.01, POL: 0 }, divida: 10.05, unix: hoje.getTime() / 1000 };
const dias = simular({ operacoes: ops, preco, polNoFimDoDia: {}, agora });
const r = resumir(dias, 0, ops);

ok("patrimônio de hoje bate com os saldos reais", perto(r.fim, 94.9 + (2 - minhasTaxas) * 1.1 + 0.01 * 3300 * 5.5 - 10.05), `fim=${r.fim}`);
ok("a conta fecha (nada sem explicação)", perto(r.sobra, 0), `sobra=${r.sobra}`);
ok("entrou = 2 POL + 100 BRZ + 0,01 WETH + 5 BRLS (preço do dia)", perto(r.entrou, 2 * 1.1 + 100 + 0.01 * usd.ETH[diaAtras(4).slice(0, 10)] * 5.5 + 5), `entrou=${r.entrou}`);
ok("saiu = 20 BRLS do trabalho", perto(r.saiu, 20) && perto(r.trabalhoSaiu, 20));
ok("custo das trocas = taxa da Reserva (0,10)", perto(r.troca, 0.1), `troca=${r.troca}`);
ok("taxas de rede = 5 operações minhas × 0,01 POL", r.nOps === 5 && perto(r.taxaPol, 0.05, 1e-9), `nOps=${r.nOps} pol=${r.taxaPol}`);
ok("taxa do cofre (0,5%) aparece como ajuste", perto(r.ajusteCofre, -0.05), `ajusteCofre=${r.ajusteCofre}`);
ok("ETH subiu: efeito positivo só no Ether", r.porMoeda.ETH.efeito > 0 && perto(r.porMoeda.BRL.efeito, 0));
ok("resultado = patrimônio − (entrou − saiu) − início", perto(r.resultado, r.fim - r.inicio - (r.entrou - r.saiu)));
ok("garantia no cofre conta como sua", perto(r.porMoeda.ETH.qtd, 0.01, 1e-9));
const r7 = resumir(dias, 3, ops);
ok("período de 3 dias começa com patrimônio > 0 e também fecha", r7.inicio > 0 && perto(r7.sobra, 0), `inicio=${r7.inicio} sobra=${r7.sobra}`);
ok("série do gráfico tem um ponto por dia", r.serie.length === dias.length && r7.serie.length === 3);

// POL que o histórico não explicou (chegou por contrato) vira ajuste, e a conta continua fechando
const dias2 = simular({ operacoes: ops, preco, polNoFimDoDia: {}, agora: { ...agora, pol: agora.pol + 1 } });
const r2 = resumir(dias2, 0, ops);
ok("POL a mais na rede vira ajuste de +1 POL", perto(r2.ajuste - r.ajuste, 1.1) && perto(r2.sobra, 0));

// Preço com pico de um dia é corrigido
const serie = { "2026-11-01": 1, "2026-11-02": 1, "2026-11-03": 1, "2026-11-04": 9, "2026-11-05": 1, "2026-11-06": 1, "2026-11-07": 1 };
limparPicos(serie);
ok("pico de preço de um dia é trocado pela mediana", serie["2026-11-04"] === 1);

// Uniswap: coloca 10 BRLS, tira 10,5 → resultado de investir +0,50
const ops3 = montarOperacoes({ carteira: EU, txs: [
  { hash: "0xa1", timestamp: diaAtras(3), block_number: 1, status: "ok", fee: { value: "0" }, from: { hash: EU }, to: { hash: PROT.nfpm, is_contract: true } },
  { hash: "0xa2", timestamp: diaAtras(1), block_number: 2, status: "ok", fee: { value: "0" }, from: { hash: EU }, to: { hash: PROT.nfpm, is_contract: true } },
], transferencias: [
  { transaction_hash: "0xa1", timestamp: diaAtras(3), log_index: 0, total: { value: wei(10) }, token: { address_hash: BRLS, type: "ERC-20" }, from: { hash: EU }, to: { hash: "0x00000000000000000000000000000000000000d1", is_contract: true } },
  { transaction_hash: "0xa2", timestamp: diaAtras(1), log_index: 0, total: { value: wei(10.5) }, token: { address_hash: BRLS, type: "ERC-20" }, from: { hash: "0x00000000000000000000000000000000000000d1", is_contract: true }, to: { hash: EU } },
], internas: [], tokens: TOKENS, protocolo: PROT });
const r3 = resumir(simular({ operacoes: ops3, preco, agora: { saldos: { BRL: 10.5, USD: 0, BTC: 0, ETH: 0, POL: 0 }, pol: 0, unix: hoje.getTime() / 1000 } }), 0, ops3);
ok("Uniswap: tirou 10,50 de 10 colocados = +0,50", perto(r3.investir, 0.5) && perto(r3.sobra, 0), `investir=${r3.investir} sobra=${r3.sobra}`);

// Criador da rede: resgate em que metade da taxa volta para ele, e taxa recebida da operação de outra pessoa
const PT = { ...PROT, tesouro: EU };
const opsT = montarOperacoes({ carteira: EU, txs: [
  { hash: "0xb1", timestamp: diaAtras(2), block_number: 1, status: "ok", fee: { value: "0" }, from: { hash: EU }, to: { hash: PROT.reserva, is_contract: true } },
  { hash: "0xb2", timestamp: diaAtras(1), block_number: 2, status: "ok", fee: { value: "0" }, from: { hash: P }, to: { hash: PROT.reserva, is_contract: true } },
], transferencias: [
  { transaction_hash: "0xb1", timestamp: diaAtras(2), log_index: 0, total: { value: wei(10) }, token: { address_hash: BRLS, type: "ERC-20" }, from: { hash: EU }, to: { hash: PROT.reserva } },
  { transaction_hash: "0xb1", timestamp: diaAtras(2), log_index: 1, total: { value: wei(9.99) }, token: { address_hash: BRZ, type: "ERC-20" }, from: { hash: PROT.reserva }, to: { hash: EU } },
  { transaction_hash: "0xb1", timestamp: diaAtras(2), log_index: 2, total: { value: wei(0.005) }, token: { address_hash: BRLS, type: "ERC-20" }, from: { hash: PROT.reserva }, to: { hash: EU } },
  { transaction_hash: "0xb2", timestamp: diaAtras(1), log_index: 0, total: { value: wei(0.05) }, token: { address_hash: BRLS, type: "ERC-20" }, from: { hash: PROT.reserva }, to: { hash: EU } },
], internas: [], tokens: TOKENS, protocolo: PT });
const b1 = opsT.find((o) => o.hash === "0xb1"), b2 = opsT.find((o) => o.hash === "0xb2");
ok("mesma moeda dos dois lados vira um número só", b1.titulo === "Trocou BRLS por BRZ na Reserva" && b1.itens.length === 2 && perto(b1.itens.find((i) => i.sim === "BRLS").qtd, 9.995, 1e-9), b1.titulo);
ok("taxa recebida pelo criador vira receita separada", b2.titulo === "Recebeu taxas da rede (criador)" && b2.taxaCriador);
const rT = resumir(simular({ operacoes: opsT, preco, agora: { saldos: { BRL: 0.045, USD: 0, BTC: 0, ETH: 0, POL: 0 }, pol: 0, unix: hoje.getTime() / 1000 } }), 0, opsT);
ok("taxas do criador somadas à parte", perto(rT.taxasCriador, 0.05) && perto(rT.troca, 0.005));

// Posição da Uniswap lida na rede: o que mudou lá dentro é resultado de investir, não ajuste
const r4 = resumir(simular({ operacoes: [ops3[0]], preco, agora: { saldos: { BRL: 0, USD: 0, BTC: 0, ETH: 0, POL: 0 }, pol: 0, uniswap: { BRL: 4, USD: 1, BTC: 0, ETH: 0, POL: 0 }, unix: hoje.getTime() / 1000 } }), 0, [ops3[0]]);
ok("Uniswap lida na rede: 10 reais viraram 4 reais + 1 dólar", perto(r4.investir, 4 + 5.5 - 10) && perto(r4.sobra, 0) && perto(r4.uniswap.USD, 1), `investir=${r4.investir} ajuste=${r4.ajuste}`);

// POL que o explorador não mostrou: (1) devolvido por um contrato numa troca, (2) chegado de fora num bloco sem operação nossa
const ROT = "0x00000000000000000000000000000000000000d2";
const opsF = montarOperacoes({ carteira: EU, txs: [
  { hash: "0xc1", timestamp: diaAtras(3), block_number: 100, status: "ok", value: wei(10), fee: { value: "0" }, from: { hash: P }, to: { hash: EU } },
  { hash: "0xc2", timestamp: diaAtras(2), block_number: 200, status: "ok", fee: { value: wei(0.1) }, from: { hash: EU }, to: { hash: ROT, is_contract: true } },
  { hash: "0xc3", timestamp: diaAtras(2), block_number: 250, status: "ok", value: wei(1), fee: { value: wei(0.1) }, from: { hash: EU }, to: { hash: P } },
], transferencias: [
  { transaction_hash: "0xc2", timestamp: diaAtras(2), block_number: 200, log_index: 0, total: { value: wei(5) }, token: { address_hash: BRLS, type: "ERC-20" }, from: { hash: EU }, to: { hash: ROT, is_contract: true } },
], internas: [], tokens: TOKENS, protocolo: PROT });
// De verdade: a troca devolveu 12 POL (interna perdida) e chegaram 3 POL de fora no bloco 230
const real = { [diaDe(Date.parse(diaAtras(3)) / 1000)]: 10, [diaDe(Date.parse(diaAtras(2)) / 1000)]: 10 - 0.1 + 12 + 3 - 1 - 0.1 };
const furosF = furosDePol(opsF, real, diaDe(hoje.getTime() / 1000));
ok("furo de POL achado no dia certo", Object.keys(furosF).length === 1 && perto(Object.values(furosF)[0], 15, 1e-9), JSON.stringify(furosF));
const blocosF = blocosParaConferir(opsF, furosF);
ok("lê só os blocos do dia com furo", JSON.stringify(blocosF) === JSON.stringify([199, 200, 249, 250]), JSON.stringify(blocosF));
const saldoB = { 199: 10, 200: 10 - 0.1 + 12, 249: 10 - 0.1 + 12 + 3, 250: 10 - 0.1 + 12 + 3 - 1 - 0.1 };
const opsC = corrigirPol(opsF, furosF, saldoB, PROT, EU);
const c2 = opsC.find((o) => o.hash === "0xc2"), fora = opsC.find((o) => o.foraDoHistorico);
ok("POL devolvido entra na própria troca", c2.cat === "troca" && perto(c2.itens.find((i) => i.nativo).qtd, 12, 1e-9), c2.titulo);
ok("POL de bloco desconhecido vira entrada (não lucro)", fora && fora.cat === "entrou" && perto(fora.itens[0].qtd, 3, 1e-9) && !fora.hash);
ok("depois de corrigir, o dia fecha", Object.keys(furosDePol(opsC, real, diaDe(hoje.getTime() / 1000))).length === 0);
const precoF = criarPrecos({ dolar: {}, usd: {}, agora: { USD_BRL: 5, POL: 0.1 }, hoje: diaDe(hoje.getTime() / 1000) });
const rF = resumir(simular({ operacoes: opsC, preco: precoF, polNoFimDoDia: real, agora: { saldos: { BRL: 0, USD: 0, BTC: 0, ETH: 0, POL: 0 }, pol: real[diaDe(Date.parse(diaAtras(2)) / 1000)], unix: hoje.getTime() / 1000 } }), 0, opsC);
ok("sem ajuste de POL: o POL achado não vira lucro escondido", perto(rF.ajusteDet?.["POL na carteira"] || 0, 0) && perto(rF.entrou, 10 * 0.5 + 3 * 0.5), JSON.stringify({ det: rF.ajusteDet, entrou: rF.entrou }));

console.log(`\n${total - falhas}/${total} verificações passaram.`);
if (falhas) process.exit(1);
