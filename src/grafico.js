// Gráfico do patrimônio (linha cheia) contra o dinheiro colocado (tracejada). Sem biblioteca.
// A distância entre as duas linhas é o lucro (patrimônio acima) ou o prejuízo (abaixo).
const reais = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: Math.abs(v) >= 1000 ? 0 : 2 });
const dataBr = (k) => new Date(`${k}T12:00:00Z`).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });

export function desenharGrafico(el, serie) {
  if (!el) return;
  if (!serie || serie.length < 2) { el.innerHTML = `<p class="mudo">O gráfico aparece com pelo menos dois dias de histórico.</p>`; return; }
  const L = 340, A = 170, m = { e: 8, d: 8, c: 14, b: 22 };
  const vals = serie.flatMap((p) => [p.valor, p.colocado]);
  let min = Math.min(...vals), max = Math.max(...vals);
  if (max - min < 1) { max += 1; min -= 1; }
  const folga = (max - min) * 0.08;
  min -= folga; max += folga;
  const x = (i) => m.e + (i / (serie.length - 1)) * (L - m.e - m.d);
  const y = (v) => m.c + (1 - (v - min) / (max - min)) * (A - m.c - m.b);
  const caminho = (campo) => serie.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p[campo]).toFixed(1)}`).join(" ");
  const area = `${caminho("valor")} L${x(serie.length - 1).toFixed(1)} ${(A - m.b).toFixed(1)} L${x(0).toFixed(1)} ${(A - m.b).toFixed(1)} Z`;
  const ultimo = serie[serie.length - 1];
  const acima = ultimo.valor >= ultimo.colocado;
  el.innerHTML = `
    <svg viewBox="0 0 ${L} ${A}" role="img" aria-label="Patrimônio de ${reais(serie[0].valor)} para ${reais(ultimo.valor)}; dinheiro colocado: ${reais(ultimo.colocado)}">
      <defs><linearGradient id="g-area" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--ipe)" stop-opacity=".28"/><stop offset="1" stop-color="var(--ipe)" stop-opacity="0"/></linearGradient></defs>
      <path d="${area}" fill="url(#g-area)"/>
      <path d="${caminho("colocado")}" fill="none" stroke="var(--mudo)" stroke-width="1.5" stroke-dasharray="4 4"/>
      <path d="${caminho("valor")}" fill="none" stroke="var(--ipe)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${x(serie.length - 1).toFixed(1)}" cy="${y(ultimo.valor).toFixed(1)}" r="4" fill="var(--ipe)"/>
      <text x="${L - m.d}" y="${m.c - 3}" class="eixo" text-anchor="end">${reais(max - folga)}</text>
      <text x="${L - m.d}" y="${A - m.b - 3}" class="eixo" text-anchor="end">${reais(min + folga)}</text>
      <text x="${m.e}" y="${A - 6}" class="eixo">${dataBr(serie[0].dia)}</text>
      <text x="${L - m.d}" y="${A - 6}" class="eixo" text-anchor="end">hoje</text>
      <line id="g-guia" x1="0" x2="0" y1="${m.c}" y2="${A - m.b}" stroke="var(--gravura-viva)" stroke-width="1" visibility="hidden"/>
    </svg>
    <p class="g-dica" aria-live="polite">${acima ? "Patrimônio acima do que você colocou: lucro." : "Patrimônio abaixo do que você colocou: prejuízo."} Toque no gráfico para ver cada dia.</p>`;
  const svg = el.querySelector("svg");
  const guia = el.querySelector("#g-guia");
  const dica = el.querySelector(".g-dica");
  const mostrar = (ev) => {
    const r = svg.getBoundingClientRect();
    const px = ((ev.clientX - r.left) / r.width) * L;
    const i = Math.max(0, Math.min(serie.length - 1, Math.round(((px - m.e) / (L - m.e - m.d)) * (serie.length - 1))));
    const p = serie[i];
    guia.setAttribute("x1", x(i)); guia.setAttribute("x2", x(i)); guia.setAttribute("visibility", "visible");
    const dif = p.valor - p.colocado;
    dica.textContent = `${dataBr(p.dia)}: patrimônio ${reais(p.valor)} · colocado ${reais(p.colocado)} · ${dif >= 0 ? "lucro" : "prejuízo"} ${reais(Math.abs(dif))}`;
  };
  svg.addEventListener("pointermove", mostrar);
  svg.addEventListener("pointerdown", mostrar);
}
