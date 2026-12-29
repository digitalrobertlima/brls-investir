// Teste da tela no navegador (celular), com a internet simulada: explorador, RPC, preços e Banco Central.
// Confere que o balanço aparece, que a conta fecha na tela e que não há erro de JavaScript nem de CSP.
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const tipos = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const servidor = createServer(async (req, res) => {
  try {
    const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const corpo = await readFile(join(raiz, p === "/" ? "index.html" : p));
    res.writeHead(200, { "content-type": tipos[extname(p) || ".html"] || "application/octet-stream" });
    res.end(corpo);
  } catch { res.writeHead(404); res.end(); }
}).listen(0);
const porta = servidor.address().port;

let falhas = 0, total = 0;
const ok = (nome, cond, extra = "") => { total++; if (cond) console.log(`PASS  ${nome}`); else { falhas++; console.log(`FAIL  ${nome} ${extra}`); } };

const EU = "0x00000000000000000000000000000000000000aa";
const P = "0x00000000000000000000000000000000000000bb";
const ZERO = "0x0000000000000000000000000000000000000000";
const RESERVA = "0x57b0a16b27edf9f03fd07bfd9e710f91e94d64df";
const BRZ = "0x4ed141110f6eeeaba9a1df36d8c26f684d2475dc", BRLS = "0x3f5fd15e3d5250ae6700bfd8f1adb6b74afca1d4", WETH = "0x7ceb23fd6bc0add59e62ac25578270cff1b9f619";
const wei = (x, casas = 18) => (BigInt(Math.round(x * 1e6)) * 10n ** BigInt(casas - 6)).toString();
const hex = (x, casas = 18) => "0x" + BigInt(wei(x, casas)).toString(16);
const agora = Date.now();
const antes = (dias) => new Date(agora - dias * 86_400_000).toISOString();

const txs = [
  { hash: "0x01", timestamp: antes(20), block_number: 10, status: "ok", value: wei(2), fee: { value: "0" }, from: { hash: P }, to: { hash: EU } },
  { hash: "0x02", timestamp: antes(20), block_number: 11, status: "ok", value: "0", fee: { value: "0" }, from: { hash: P }, to: { hash: BRZ, is_contract: true } },
  { hash: "0x03", timestamp: antes(12), block_number: 12, status: "ok", value: "0", method: "emitir", fee: { value: wei(0.01) }, from: { hash: EU }, to: { hash: RESERVA, is_contract: true } },
  { hash: "0x04", timestamp: antes(6), block_number: 13, status: "ok", value: "0", fee: { value: "0" }, from: { hash: P }, to: { hash: WETH, is_contract: true } },
];
const trs = [
  { transaction_hash: "0x02", timestamp: antes(20), block_number: 11, log_index: 0, total: { value: wei(100) }, token: { address_hash: BRZ, type: "ERC-20" }, from: { hash: P }, to: { hash: EU } },
  { transaction_hash: "0x03", timestamp: antes(12), block_number: 12, log_index: 0, total: { value: wei(100) }, token: { address_hash: BRZ, type: "ERC-20" }, from: { hash: EU }, to: { hash: RESERVA, is_contract: true } },
  { transaction_hash: "0x03", timestamp: antes(12), block_number: 12, log_index: 1, total: { value: wei(99.9) }, token: { address_hash: BRLS, type: "ERC-20" }, from: { hash: ZERO }, to: { hash: EU } },
  { transaction_hash: "0x04", timestamp: antes(6), block_number: 13, log_index: 0, total: { value: wei(0.01) }, token: { address_hash: WETH, type: "ERC-20" }, from: { hash: P }, to: { hash: EU } },
];
const llama = { coins: {} };
for (const [end, base] of [["0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270", 0.2], [WETH, 3000], ["0x1bfd67037b42cf73acf2047067bd4f2c47d9bfd6", 90000]]) {
  llama.coins[`polygon:${end}`] = { prices: Array.from({ length: 30 }, (_, i) => ({ timestamp: Math.floor((agora - (29 - i) * 86_400_000) / 1000), price: base * (1 + i * 0.004) })) };
}
const ptax = { value: Array.from({ length: 30 }, (_, i) => ({ cotacaoVenda: 5.4, dataHoraCotacao: new Date(agora - i * 86_400_000).toISOString().slice(0, 10) + " 13:00:00.000" })) };
const implantacao = { CofreCripto: "0x022F691E6FA86dd5BCa5CD885F8B508005A2D457", EscrowTrabalho: "0xe1045bf93c1F88c5C41C105c795c41075f68bd17", ReservaBRL: RESERVA, xBRL: BRLS, criptos: [WETH, "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270"] };

const NFPM = "0xc36442b4a4522e871399cd717abdd847ab11fe88", USDC = "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359", POOL = "00000000000000000000000000000000000000cc";
const w = (x) => (typeof x === "bigint" ? (x < 0n ? x + 2n ** 256n : x) : BigInt(x)).toString(16).padStart(64, "0");
const posicao = "0x" + [0, 0, BRLS, USDC, 500, -300000n, -290000n, 10n ** 15n, 0, 0, 0, 0].map((v) => (typeof v === "string" ? v.slice(2).padStart(64, "0") : w(v))).join("");
const sqrtX96 = BigInt(Math.round(Math.sqrt(0.185 * 1e6 / 1e18) * 2 ** 48)) * 2n ** 48n;
function rpc(c) {
  if (c.method === "eth_call" && c.params[0].to.toLowerCase() === NFPM) {
    const sel = c.params[0].data.slice(0, 10);
    if (sel === "0x70a08231") return "0x" + w(1);
    if (sel === "0x2f745c59") return "0x" + w(7);
    if (sel === "0x99fbab88") return posicao;
  }
  if (c.method === "eth_call" && c.params[0].data === "0x3850c7bd") return "0x" + w(sqrtX96) + "0".repeat(64 * 6);
  if (c.method === "eth_call" && c.params[0].data.startsWith("0x1698ee82")) return "0x" + POOL.padStart(64, "0");
  if (c.method === "eth_getBalance") return c.params[1] === "latest" ? hex(1.99) : null; // histórico de POL: sem arquivo (não corrige)
  if (c.method === "eth_call") {
    const { to, data } = c.params[0];
    if (data.startsWith("0xee94f461")) return "0x" + "0".repeat(128);
    if (to.toLowerCase() === BRLS) return hex(99.9);
    if (to.toLowerCase() === WETH) return hex(0.01);
    return "0x0";
  }
  return null;
}

const navegador = await chromium.launch();
const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const pagina = await ctx.newPage();
const erros = [], csp = [];
pagina.on("pageerror", (e) => erros.push(e.message));
pagina.on("console", (m) => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
await pagina.route(/^https:\/\//, async (route) => {
  const req = route.request();
  const u = new URL(req.url());
  const json = (b) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(b) });
  if (u.host === "polygon.blockscout.com") {
    if (u.pathname.endsWith("/transactions")) return json({ items: txs, next_page_params: null });
    if (u.pathname.endsWith("/token-transfers")) return json({ items: trs, next_page_params: null });
    return json({ items: [], next_page_params: null });
  }
  if (u.host === "coins.llama.fi" && u.pathname.startsWith("/chart")) return json(llama);
  if (u.host === "coins.llama.fi") return json({ coins: Object.fromEntries(Object.entries(llama.coins).map(([k, v]) => [k, { price: v.prices.at(-1).price }])) });
  if (u.host === "olinda.bcb.gov.br") return json(ptax);
  if (u.host === "economia.awesomeapi.com.br") return json({ USDBRL: { bid: "5.40" } });
  if (u.host === "digitalrobertlima.github.io") return json(implantacao);
  if (req.method() === "POST") {
    const corpo = JSON.parse(req.postData());
    const resp = (Array.isArray(corpo) ? corpo : [corpo]).map((c) => ({ jsonrpc: "2.0", id: c.id, result: rpc(c) }));
    return json(Array.isArray(corpo) ? resp : resp[0]);
  }
  return route.fulfill({ status: 404, body: "" });
});

// Em breve: sem ?revisar=1 o app não lê nada da internet e não mostra números
let pedidos = 0;
pagina.on("request", (r) => { if (!r.url().startsWith(`http://127.0.0.1:${porta}`)) pedidos++; });
await pagina.goto(`http://127.0.0.1:${porta}/?conta=${EU}`);
await pagina.waitForSelector("h2");
ok("em breve: mostra o aviso com o motivo", /em breve/i.test(await pagina.textContent("h2")) && (await pagina.textContent("body")).includes("Por que ainda não?"));
ok("em breve: não lê nada da internet", pedidos === 0, `${pedidos} pedidos`);
ok("em breve: não mostra saldo nem campo de endereço", !(await pagina.$(".cedula")) && !(await pagina.$("#campo-conta")));

// Perguntar a uma IA: texto curto, fixo, mostrado antes; copia ou deixa marcado
const { RESUMO_IA, TETO_IA } = await import(join(raiz, "src/resumo-ia.js"));
ok(`texto para a IA cabe em ${TETO_IA} letras`, RESUMO_IA.length <= TETO_IA, `${RESUMO_IA.length}`);
ok("texto para a IA não leva endereço nem promete rendimento", !/0x[0-9a-f]{4}/i.test(RESUMO_IA) && !/rende|a\.a\.|APY|ao ano/i.test(RESUMO_IA.replace("Não promete rendimento", "")));
ok("texto manda a IA não pedir as palavras", /não me peça minhas palavras/.test(RESUMO_IA));
await pagina.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t) => { globalThis.__copiado = t; } } }));
await pagina.click("#ia");
ok("a pessoa vê o texto antes de copiar", (await pagina.inputValue("#ia-texto")) === RESUMO_IA);
await pagina.click("#ia-copiar");
ok("copia o mesmo texto e avisa", (await pagina.evaluate(() => globalThis.__copiado)) === RESUMO_IA && /Copiado/.test(await pagina.textContent("#ia-aviso")));
await pagina.click("#ia-fechar");
await pagina.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => { throw new Error("negado"); } } }));
await pagina.click("#ia");
await pagina.click("#ia-copiar");
ok("sem permissão de copiar, o texto fica marcado", await pagina.evaluate(() => { const t = document.querySelector("#ia-texto"); return t.selectionEnd - t.selectionStart === t.value.length; }));
for (const w of [320, 820, 1440]) {
  await pagina.setViewportSize({ width: w, height: 800 });
  ok(`caixa da IA cabe em ${w}px`, await pagina.evaluate(() => { const r = document.querySelector("#ia-caixa").getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth; }));
}
await pagina.click("#ia-fechar");
await pagina.setViewportSize({ width: 390, height: 844 });

await pagina.goto(`http://127.0.0.1:${porta}/?revisar=1`);
await pagina.waitForSelector("#campo-conta");
ok("sem conta: pede o endereço", await pagina.isVisible("#campo-conta"));
await pagina.fill("#campo-conta", "0x123");
await pagina.click("#form-conta button");
ok("endereço inválido não abre", await pagina.isVisible("#campo-conta"));
await pagina.fill("#campo-conta", EU);
await pagina.click("#form-conta button");
await pagina.waitForSelector(".cedula .saldo", { timeout: 30_000 });
const saldo = await pagina.textContent(".cedula .saldo");
const sP = Number(sqrtX96) / 2 ** 96, sA = Math.sqrt(1.0001 ** -300000), sB = Math.sqrt(1.0001 ** -290000), L = 1e15;
const naUni = (L * (sB - sP)) / (sP * sB) / 1e18 + (L * (sP - sA)) / 1e6 * 5.4;
const esperado = naUni + 99.9 + 1.99 * 0.2 * (1 + 29 * 0.004) * 5.4 + 0.01 * 3000 * (1 + 29 * 0.004) * 5.4;
const lido = Number(saldo.replace(/[^\d,]/g, "").replace(",", "."));
ok("patrimônio de hoje = BRLS + POL + WETH a preço de agora", Math.abs(lido - esperado) < 0.02, `${saldo} vs ${esperado.toFixed(2)}`);
ok("mostra lucro ou prejuízo", /Lucro|Prejuízo/.test(await pagina.textContent(".resultado")));
const ponte = await pagina.textContent(".ponte");
ok("ponte tem entrou, saiu, preço, trocas e taxas", ["Entrou", "Saiu", "Variação de preço", "Custo das trocas", "Taxas de rede"].every((t) => ponte.includes(t)));
ok("ponte não tem 'Não explicado' (a conta fecha)", !ponte.includes("Não explicado"));
ok("cartões por moeda: Real, Dólar (da Uniswap), Ether e POL", (await pagina.$$eval(".moeda h3", (l) => l.map((x) => x.textContent))).join() === "Real,Dólar,Ether,POL");
ok("gráfico desenhado", await pagina.isVisible("#grafico svg"));
ok("posição da Uniswap lida da rede, dentro da faixa", /Posição nº 7 · BRLS\/USDC · dentro da faixa/.test(await pagina.textContent("body")) && !(await pagina.textContent("body")).includes("(estimado)"));
ok("operações listadas com título simples", (await pagina.textContent(".ops")).includes("Trocou BRZ por BRLS na Reserva"));
await pagina.screenshot({ path: join(raiz, "tests", "tela-tudo.png"), fullPage: true });
await pagina.click('[data-periodo="7"]');
ok("período de 7 dias: resultado recalculado", (await pagina.textContent(".resultado")).includes("em 7 dias"));
await pagina.click(".ponte-linha summary");
ok("toque numa linha explica o número", await pagina.isVisible(".ponte-linha[open] p"));
await pagina.screenshot({ path: join(raiz, "tests", "tela-7dias.png"), fullPage: true });
ok("sem texto de rendimento prometido", !/rende|a\.a\.|APY|ao ano/i.test(await pagina.textContent("body")));
ok("sem erros de JavaScript", erros.length === 0, erros.join(" | "));
ok("sem violação de CSP", csp.length === 0, csp.join(" | "));

// Segunda abertura: usa o histórico guardado no aparelho
await pagina.reload();
await pagina.waitForSelector("[data-conta]");
ok("carteira vista antes aparece para um toque", await pagina.isVisible(`[data-conta="${EU}"]`));

await navegador.close();
servidor.close();
console.log(`\n${total - falhas}/${total} verificações passaram.`);
if (falhas) process.exit(1);
