// Ordem de carga: rede pela ponte (APK) → rede educada → app.
import "./rede-ponte.js";
import "./rede-educada.js";
import { roseta } from "./marca.js";
import { abrirIA } from "./resumo-ia.js";
document.getElementById("marca").innerHTML = roseta({ tam: 36, tracos: 4, rotulo: "BRLS" });
document.getElementById("ia").onclick = abrirIA;
await import("./app.js");
