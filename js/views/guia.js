// Guia numerada para impressão (A4) e pré-visualização.
import { esc, fmtNum, fmtData, fmtDataHora } from "../util.js";
import { abrir, ic } from "../ui.js";

const LOGO = "https://www.tjrj.jus.br/documents/10136/0/logo-pjerj-azul.png/016f593b-4e10-5049-0665-7fcdc83b9c43?t=1666195485402";
const TITULOS = { entrada: "Guia de entrada", saida: "Guia de saída", transferencia: "Guia de transferência", ajuste: "Ajuste de inventário" };

export function htmlGuia(g) {
  const patrimonio = g.modulo === "patrimonio";
  const titulo = g.inventario ? `Inventário · ${g.inventario.local}` : patrimonio && g.tipo === "transferencia" ? "Termo de transferência de bem" : g.motivo === "Retorno de evento" ? "Retorno de evento" : TITULOS[g.tipo] || "Guia";
  const transf = g.tipo === "transferencia", ajuste = g.tipo === "ajuste";
  const linhas = g.linhas || [];
  const dados = [
    ["Data", fmtDataHora(g.criadoEm)], ["Motivo", g.motivo], ["Evento", g.evento], ["Documento", g.documento],
    [transf ? "Responsável" : g.tipo === "entrada" ? "Entregue por" : "Recebido por", g.responsavel], ["Destino", transf ? g.destino : ""], ["Registrado por", g.usuarioEmail]
  ].filter(([, v]) => v);
  return `<div class="guia">
    <div class="guia-head"><img src="${LOGO}" alt="" /><div><h1>Cerimonial da Presidência · TJRJ</h1><p>${esc(titulo)} · Acervo e estoque</p></div><div class="guia-num"><span>Nº</span><b>${esc(g.numero || "—")}</b></div></div>
    <dl class="guia-dados">${dados.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
    <table><thead><tr><th>#</th>${patrimonio ? "<th>Tombamento</th>" : ""}<th>Item</th><th>Origem</th>${transf ? "<th>Destino</th>" : ""}${patrimonio ? "" : "<th>Lote</th>"}<th class="n">${ajuste ? "Diferença" : "Qtd."}</th><th>Un.</th></tr></thead>
    <tbody>${linhas.map((l, i) => `<tr><td>${i + 1}</td>${patrimonio ? `<td>${esc(l.tombamento || "")}</td>` : ""}<td>${esc(l.itemNome)}</td><td>${esc(l.origem || "")}</td>${transf ? `<td>${esc(l.destino || g.destino || "")}</td>` : ""}${patrimonio ? "" : `<td>${esc(l.lote || "")}</td>`}<td class="n">${ajuste && l.quantidade > 0 ? "+" : ""}${fmtNum(l.quantidade)}</td><td>${esc(l.unidade || "un")}</td></tr>`).join("")}</tbody></table>
    ${g.inventario ? `<p style="margin-top:12px">${fmtNum(g.inventario.conferidos)} de ${fmtNum(g.inventario.total)} itens conferidos · ${g.inventario.diferencas ? `${fmtNum(g.inventario.diferencas)} com diferença (listados acima)` : "nenhuma diferença encontrada"}.</p>` : ""}
    ${g.observacao ? `<p style="margin-top:12px"><b>Observação:</b> ${esc(g.observacao)}</p>` : ""}
    <div class="guia-ass"><div>${g.tipo === "entrada" ? "Entregue por" : "Responsável pela saída"}</div><div>${g.tipo === "entrada" ? "Recebido no Cerimonial por" : "Recebido por"}</div></div>
    <p class="guia-rodape">Documento gerado pelo sistema de acervo e estoque do Cerimonial da Presidência em ${esc(new Date().toLocaleString("pt-BR"))}.</p>
  </div>`;
}

// Relatório do evento: o que saiu e, depois da conferência, o que voltou e o que se perdeu.
export function htmlRelatorioEvento(ev) {
  const concl = ev.status === "concluido", itens = ev.itens || [];
  const tot = c => itens.reduce((s, x) => s + Number(x[c] || 0), 0);
  return `<div class="guia">
    <div class="guia-head"><img src="${LOGO}" alt="" /><div><h1>Cerimonial da Presidência · TJRJ</h1><p>Relatório de evento · Acervo e estoque</p></div><div class="guia-num"><span>Data</span><b>${esc(fmtData(ev.data))}</b></div></div>
    <dl class="guia-dados">${[["Evento", ev.nome], ["Onde", ev.local], ["Responsável", ev.responsavel], ["Situação", concl ? "Retorno conferido" : "Itens fora"], ["Guias", (ev.guias || []).join(", ")]].filter(([, v]) => v).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
    <table><thead><tr><th>#</th><th>Item</th><th>Origem</th><th class="n">Saiu</th>${concl ? '<th class="n">Voltou</th><th class="n">Quebrou</th><th class="n">Perdeu</th><th class="n">Consumido</th>' : '<th class="n">Voltou</th>'}<th>Un.</th></tr></thead>
    <tbody>${itens.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.itemNome)}</td><td>${esc(x.origem || "")}</td><td class="n">${fmtNum(x.saiu)}</td>${concl ? `<td class="n">${fmtNum(x.voltou)}</td><td class="n">${fmtNum(x.quebrou)}</td><td class="n">${fmtNum(x.perdeu)}</td><td class="n">${fmtNum(x.consumiu)}</td>` : '<td class="n"></td>'}<td>${esc(x.unidade || "un")}</td></tr>`).join("")}
      <tr><td></td><td><b>Total</b></td><td></td><td class="n"><b>${fmtNum(tot("saiu"))}</b></td>${concl ? `<td class="n"><b>${fmtNum(tot("voltou"))}</b></td><td class="n"><b>${fmtNum(tot("quebrou"))}</b></td><td class="n"><b>${fmtNum(tot("perdeu"))}</b></td><td class="n"><b>${fmtNum(tot("consumiu"))}</b></td>` : "<td></td>"}<td></td></tr></tbody></table>
    ${ev.observacaoRetorno ? `<p style="margin-top:12px"><b>Na volta:</b> ${esc(ev.observacaoRetorno)}</p>` : ""}
    <div class="guia-ass"><div>Responsável pelos itens</div><div>Conferido no Cerimonial por</div></div>
    <p class="guia-rodape">Documento gerado pelo sistema de acervo e estoque do Cerimonial da Presidência em ${esc(new Date().toLocaleString("pt-BR"))}.</p>
  </div>`;
}

function imprimirHtml(html) {
  const area = document.getElementById("area-impressao");
  area.innerHTML = html;
  const limpar = () => { area.innerHTML = ""; window.removeEventListener("afterprint", limpar); };
  window.addEventListener("afterprint", limpar);
  setTimeout(() => window.print(), 60);
}
export const imprimirRelatorioEvento = ev => imprimirHtml(htmlRelatorioEvento(ev));
export const imprimirFolha = html => imprimirHtml(html);

export function imprimirGuia(g) {
  const area = document.getElementById("area-impressao");
  area.innerHTML = htmlGuia(g);
  const limpar = () => { area.innerHTML = ""; window.removeEventListener("afterprint", limpar); };
  window.addEventListener("afterprint", limpar);
  setTimeout(() => window.print(), 60);
}

export function verGuia(g) {
  const d = abrir({
    tipo: "sheet", classe: "lg", eyebrow: "Guia", titulo: `Guia nº ${g.numero || "—"}`,
    corpo: `<div style="border:1px solid var(--line);border-radius:12px;padding:24px;background:#fff">${htmlGuia(g)}</div>`,
    rodape: `<button class="btn btn-secondary" type="button" data-fechar>Fechar</button><button class="btn btn-primary" type="button" data-imprimir>${ic("printer")}Imprimir</button>`
  });
  d.el.querySelector("[data-imprimir]").addEventListener("click", () => imprimirGuia(g));
}
