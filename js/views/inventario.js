// Inventário guiado: conta um armário de cada vez e registra todas as diferenças numa guia.
import { MODULOS, MODULOS_ESTOQUE, lotesOrdenados } from "../modulos.js";
import { state, itens, locais } from "../store.js";
import { esc, norm, numero, fmtNum, fmtData, plural, toMillis, ordenarPt } from "../util.js";
import { abrir, ic, icones, toast, erro, confirmar, vazio, ocupado } from "../ui.js";
import { registrarMovimentacao } from "../ops.js";
import { imprimirGuia, imprimirFolha } from "./guia.js";

const LOGO = "https://www.tjrj.jus.br/documents/10136/0/logo-pjerj-azul.png/016f593b-4e10-5049-0665-7fcdc83b9c43?t=1666195485402";

// Uma linha por item (materiais) ou por lote (bebidas).
function linhasDoLocal(local) {
  const linhas = [];
  MODULOS_ESTOQUE.forEach(mod => itens(mod).filter(i => norm(i.localizacao) === norm(local)).sort((a, b) => ordenarPt(a.nome, b.nome)).forEach(i => {
    if (MODULOS[mod].perecivel) {
      const lotes = lotesOrdenados(i);
      if (!lotes.length) linhas.push({ modulo: mod, item: i, loteId: "", lote: "Sem saldo", sistema: 0 });
      lotes.forEach(l => linhas.push({ modulo: mod, item: i, loteId: l.id, lote: l.validade ? `Validade ${fmtData(l.validade)}` : "Sem validade", sistema: numero(l.quantidade) }));
    } else linhas.push({ modulo: mod, item: i, loteId: "", lote: "", sistema: numero(i.quantidade) });
  }));
  return linhas;
}
export const ultimoInventario = local => state.guias.filter(g => g.inventario && norm(g.inventario.local) === norm(local)).sort((a, b) => toMillis(b.criadoEm) - toMillis(a.criadoEm))[0] || null;

export function montar(el, params) {
  el.innerHTML = `
    <div class="page-head"><div><h1 class="page-title">Inventário</h1><p class="page-sub">Conte um armário de cada vez. O sistema compara com o saldo e registra as diferenças numa guia só.</p></div></div>
    <div class="grid-cards" id="inv-locais"></div>`;
  function render() {
    const lista = locais().map(l => ({ ...l, linhas: linhasDoLocal(l.nome) })).filter(l => l.linhas.length);
    el.querySelector("#inv-locais").innerHTML = lista.length ? lista.map(l => {
      const ult = ultimoInventario(l.nome), num = String(l.nome).match(/\d+/)?.[0];
      return `<article class="card inv-card">
        <div class="row"><div class="inv-num">${esc(num ? num.padStart(2, "0") : "·")}</div><div class="grow"><strong class="truncate" style="display:block">${esc(l.nome)}</strong><span class="cell-sub">${plural(new Set(l.linhas.map(x => x.item.id)).size, "item", "itens")} · ${plural(l.linhas.reduce((s, x) => s + x.sistema, 0), "unidade", "unidades")}</span></div></div>
        <p class="cell-sub">${ult ? `Último inventário em ${fmtData(ult.criadoEm)} · ${ult.inventario.diferencas ? plural(ult.inventario.diferencas, "diferença", "diferenças") : "sem diferenças"}` : "Ainda não inventariado"}</p>
        <div class="row"><button class="btn btn-primary btn-sm" type="button" data-contar="${esc(l.nome)}">${ic("clipboard-list")}Contar agora</button><button class="btn btn-ghost btn-sm" type="button" data-folha="${esc(l.nome)}">${ic("printer")}Folha de contagem</button></div>
      </article>`;
    }).join("") : `<div class="card" style="grid-column:1/-1">${vazio({ icone: "clipboard-list", titulo: "Nenhum local com itens", texto: "Cadastre itens com local para fazer o inventário." })}</div>`;
    icones();
  }
  el.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.contar) return abrirContagem(b.dataset.contar);
    if (b.dataset.folha) return imprimirFolha(folha(b.dataset.folha));
  });
  render();
  if (params.local) setTimeout(() => abrirContagem(params.local), 50);
  return { atualizar: ch => { if (ch.has("materiais") || ch.has("bebidas") || ch.has("guias") || ch.has("locais")) render(); } };
}

// Folha impressa para contar no papel (às cegas: sem o saldo do sistema, para não induzir a contagem).
function folha(local) {
  const linhas = linhasDoLocal(local);
  return `<div class="guia">
    <div class="guia-head"><img src="${LOGO}" alt="" /><div><h1>Cerimonial da Presidência · TJRJ</h1><p>Folha de contagem · ${esc(local)}</p></div><div class="guia-num"><span>Data</span><b>____/____/______</b></div></div>
    <p style="margin:10px 0;font-size:11px;color:#475569">Conte cada item e anote a quantidade encontrada. O saldo do sistema não aparece de propósito, para a contagem ser feita sem influência.</p>
    <table><thead><tr><th>#</th><th>Item</th><th>Lote</th><th>Un.</th><th style="width:90px">Contagem</th><th style="width:160px">Observação</th></tr></thead>
    <tbody>${linhas.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.item.nome)}</td><td>${esc(x.lote)}</td><td>${esc(x.item.unidade || "un")}</td><td style="height:22px"></td><td></td></tr>`).join("")}</tbody></table>
    <div class="guia-ass"><div>Contado por</div><div>Conferido por</div></div>
  </div>`;
}

export function abrirContagem(local) {
  const linhas = linhasDoLocal(local).map(x => ({ ...x, contagem: "" }));
  let filtro = "";
  const dlg = abrir({
    tipo: "sheet", classe: "lg", eyebrow: "Inventário", titulo: local,
    sub: "Digite a quantidade encontrada. Itens em branco não são alterados.",
    corpo: `<div class="toolbar" style="margin-bottom:12px"><label class="input-icon"><span class="sr-only">Buscar</span>${ic("search")}<input class="input" type="search" id="ic-busca" placeholder="Buscar item…" /></label><button class="btn btn-secondary btn-sm" type="button" data-iguais>${ic("check-check")}Preencher em branco com o saldo</button></div>
      <div class="table-card card"><div class="table-scroll"><table class="tbl tbl-contagem"><thead><tr><th>Item</th><th class="num">Sistema</th><th class="num" style="width:120px">Contado</th><th class="num">Diferença</th></tr></thead><tbody id="ic-corpo"></tbody></table></div></div>
      <div class="field" style="margin-top:16px"><label for="ic-obs">Observação</label><textarea class="textarea" id="ic-obs" placeholder="Ex.: caixa de madeira conferida peça por peça"></textarea></div>`,
    rodape: `<div class="resumo-mov esq" id="ic-resumo"></div><button class="btn btn-secondary" type="button" data-fechar>Cancelar</button><button class="btn btn-primary" type="button" id="ic-ok">${ic("clipboard-check")}Concluir inventário</button>`
  });
  const $ = s => dlg.el.querySelector(s);
  const dif = x => x.contagem === "" ? null : numero(x.contagem) - x.sistema;
  const celDif = x => { const d = dif(x); return d === null ? '<span class="muted">—</span>' : d === 0 ? '<span class="badge badge-ok">Confere</span>' : `<span class="badge ${d > 0 ? "badge-info" : "badge-danger"}">${d > 0 ? "+" : ""}${fmtNum(d)}</span>`; };
  function render() {
    const termo = norm(filtro);
    $("#ic-corpo").innerHTML = linhas.map((x, i) => termo && !norm(x.item.nome).includes(termo) ? "" : `<tr>
      <td><div class="cell-main">${esc(x.item.nome)}</div><div class="cell-sub">${esc(MODULOS[x.modulo].titulo)}${x.lote ? ` · ${esc(x.lote)}` : ""}</div></td>
      <td class="num">${fmtNum(x.sistema)} <span class="muted small">${esc(x.item.unidade || "un")}</span></td>
      <td class="num"><input class="input input-sm mono" type="number" min="0" inputmode="numeric" data-i="${i}" value="${esc(x.contagem)}" aria-label="Contagem de ${esc(x.item.nome)}" style="width:96px;text-align:right" /></td>
      <td class="num" data-dif="${i}">${celDif(x)}</td></tr>`).join("");
    resumo(); icones();
  }
  function resumo() {
    const feitas = linhas.filter(x => x.contagem !== ""), difs = feitas.filter(x => dif(x) !== 0);
    $("#ic-resumo").innerHTML = `<span><b>${fmtNum(feitas.length)}</b> de ${fmtNum(linhas.length)} conferidos</span>${difs.length ? `<span><b style="color:var(--danger)">${fmtNum(difs.length)}</b> com diferença</span>` : ""}`;
  }
  $("#ic-corpo").addEventListener("input", e => {
    const i = Number(e.target.dataset.i); if (Number.isNaN(i)) return;
    linhas[i].contagem = e.target.value === "" ? "" : Math.max(0, numero(e.target.value));
    dlg.el.querySelector(`[data-dif="${i}"]`).innerHTML = celDif(linhas[i]);
    resumo();
  });
  $("#ic-corpo").addEventListener("keydown", e => {
    if (e.key !== "Enter" || !e.target.dataset.i) return;
    e.preventDefault();
    const todos = [...dlg.el.querySelectorAll("#ic-corpo input")], k = todos.indexOf(e.target);
    todos[k + 1]?.focus(); todos[k + 1]?.select();
  });
  $("#ic-busca").addEventListener("input", e => { filtro = e.target.value; render(); });
  dlg.el.querySelector("[data-iguais]").addEventListener("click", () => { linhas.forEach(x => { if (x.contagem === "") x.contagem = x.sistema; }); render(); });
  $("#ic-ok").addEventListener("click", async e => {
    const feitas = linhas.filter(x => x.contagem !== "");
    if (!feitas.length) return toast("Conte pelo menos um item.", "aviso");
    const faltam = linhas.length - feitas.length;
    if (faltam && !await confirmar({ titulo: "Concluir com itens sem contagem?", mensagem: `${plural(faltam, "item ficou", "itens ficaram")} em branco e não ${faltam === 1 ? "vai ser alterado" : "vão ser alterados"}.`, confirmar: "Concluir assim" })) return;
    ocupado(e.target.closest("button"), async () => {
      try {
        const guia = await registrarMovimentacao({
          tipo: "ajuste", motivo: "Inventário", observacao: [`Inventário do ${local}`, $("#ic-obs").value].filter(Boolean).join(" · "),
          linhas: feitas.map(x => ({ modulo: x.modulo, itemId: x.item.id, contagem: numero(x.contagem), loteId: x.loteId || undefined })),
          inventario: { local, conferidos: feitas.length, total: linhas.length }
        });
        dlg.fechar();
        const n = guia.inventario?.diferencas || 0;
        toast(`Inventário concluído · ${n ? plural(n, "diferença ajustada", "diferenças ajustadas") : "nenhuma diferença"} · guia nº ${guia.numero}.`, "sucesso", { acao: "Imprimir", onAcao: () => imprimirGuia(guia), duracao: 9000 });
      } catch (err) { erro(err, "Não foi possível concluir o inventário."); }
    }, "Concluindo…");
  });
  render();
  setTimeout(() => dlg.el.querySelector("#ic-corpo input")?.focus(), 60);
  return dlg;
}
