// Eventos: itens que saem para uma solenidade e a conferência do que voltou.
import { MODULOS, STATUS_EVENTO } from "../modulos.js";
import { state, onChange } from "../store.js";
import { esc, numero, norm, fmtNum, fmtData, diasAte, dataLocal, plural, debounce } from "../util.js";
import { abrir, ic, icones, toast, erro, confirmar, vazio, ocupado } from "../ui.js";
import { cancelarEvento, conferirRetorno } from "../ops.js";
import { formEvento } from "./formularios.js";
import { abrirMovimentacao } from "./nova-movimentacao.js";
import { imprimirRelatorioEvento } from "./guia.js";

const FILTROS = [["proximos", "Próximos"], ["fora", "Itens fora"], ["concluidos", "Concluídos"], ["todos", "Todos"]];
const evento = id => state.eventos.find(e => e.id === id) || null;
const totais = ev => (ev.itens || []).reduce((t, x) => ({ saiu: t.saiu + numero(x.saiu), voltou: t.voltou + numero(x.voltou), perdas: t.perdas + numero(x.quebrou) + numero(x.perdeu) }), { saiu: 0, voltou: 0, perdas: 0 });

function blocoData(ev) {
  const d = dataLocal(ev.data);
  return `<div class="ev-data"><b>${d ? String(d.getDate()).padStart(2, "0") : "—"}</b><span>${d ? d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "") : ""}</span></div>`;
}

export function montar(el, params) {
  let filtro = FILTROS.some(f => f[0] === params.filtro) ? params.filtro : "proximos", busca = "";
  el.innerHTML = `
    <div class="page-head"><div><h1 class="page-title">Eventos</h1><p class="page-sub">Separe os itens de cada solenidade e confira na volta o que retornou, quebrou ou se perdeu.</p></div>
      <div class="page-actions"><button class="btn btn-primary" type="button" data-acao="novo">${ic("plus")}Novo evento</button></div></div>
    <div class="toolbar"><label class="input-icon"><span class="sr-only">Buscar</span>${ic("search")}<input class="input" type="search" id="ev-busca" placeholder="Buscar evento ou local…" /></label><div class="chips" id="ev-chips"></div></div>
    <div id="ev-lista" class="stack" style="gap:10px"></div>`;
  el.querySelector("#ev-busca").addEventListener("input", e => { busca = e.target.value; render(); });

  function render() {
    const hoje = new Date().toISOString().slice(0, 10), termo = norm(busca);
    const conta = {
      proximos: state.eventos.filter(e => e.status === "planejado").length,
      fora: state.eventos.filter(e => e.status === "em_andamento").length,
      concluidos: state.eventos.filter(e => e.status === "concluido").length,
      todos: state.eventos.length
    };
    el.querySelector("#ev-chips").innerHTML = FILTROS.map(([v, r]) => `<button type="button" class="chip ${filtro === v ? "ativo" : ""}" data-filtro="${v}">${r}<span class="count">${conta[v]}</span></button>`).join("");
    let lista = state.eventos.filter(e => filtro === "todos" || (filtro === "proximos" && e.status === "planejado") || (filtro === "fora" && e.status === "em_andamento") || (filtro === "concluidos" && e.status === "concluido"));
    if (termo) lista = lista.filter(e => [e.nome, e.local, e.responsavel].some(v => norm(v).includes(termo)));
    if (filtro === "proximos") lista = [...lista].sort((a, b) => String(a.data).localeCompare(String(b.data)));
    el.querySelector("#ev-lista").innerHTML = lista.length ? lista.map(ev => {
      const [rot, cls] = STATUS_EVENTO[ev.status] || [ev.status, ""], t = totais(ev), dias = diasAte(ev.data);
      const quando = ev.status === "planejado" ? (dias === 0 ? "Hoje" : dias === 1 ? "Amanhã" : dias > 1 ? `Em ${dias} dias` : `Era para ${fmtData(ev.data)}`) : fmtData(ev.data);
      const resumo = ev.status === "planejado" ? "Nenhum item separado ainda" : ev.status === "em_andamento" ? `${plural(t.saiu, "unidade fora", "unidades fora")} · ${plural((ev.itens || []).length, "item", "itens")}` : ev.status === "concluido" ? `${fmtNum(t.voltou)} de ${fmtNum(t.saiu)} voltaram${t.perdas ? ` · ${fmtNum(t.perdas)} perdas` : ""}` : "";
      return `<button type="button" class="card ev-card" data-abrir="${ev.id}">
        ${blocoData(ev)}
        <div class="grow"><div class="row" style="flex-wrap:wrap;gap:6px"><strong class="cell-main">${esc(ev.nome)}</strong><span class="badge ${cls}">${rot}</span></div>
          <div class="cell-sub">${esc([quando, ev.local].filter(Boolean).join(" · "))}</div><div class="cell-sub">${esc(resumo)}</div></div>
        ${ic("chevron-right")}
      </button>`;
    }).join("") : `<div class="card">${vazio({ icone: "calendar-days", titulo: filtro === "proximos" ? "Nenhum evento planejado" : "Nenhum evento aqui", texto: "Crie o evento, registre a saída dos itens por ele e, na volta, confira o que retornou.", acao: `<button class="btn btn-primary" type="button" data-acao="novo">${ic("plus")}Novo evento</button>` })}</div>`;
    icones();
  }

  el.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.acao === "novo") return formEvento(null, id => abrirEvento(id));
    if (b.dataset.filtro) { filtro = b.dataset.filtro; return render(); }
    if (b.dataset.abrir) return abrirEvento(b.dataset.abrir);
  });
  render();
  if (params.evento) setTimeout(() => abrirEvento(params.evento), 50);
  return { atualizar: ch => { if (ch.has("eventos")) render(); } };
}

export function abrirEvento(id) {
  let desligar = null;
  const dlg = abrir({ tipo: "sheet", classe: "lg", eyebrow: "Evento", titulo: "…", corpo: `<div id="evd" class="stack"></div>`, onClose: () => desligar?.() });
  const corpo = dlg.el.querySelector("#evd");
  desligar = onChange(ch => { if (ch.has("eventos")) render(); });

  function render() {
    const ev = evento(id);
    if (!ev) { corpo.innerHTML = vazio({ icone: "calendar-x", titulo: "Evento não encontrado" }); return icones(); }
    const [rot, cls] = STATUS_EVENTO[ev.status] || [ev.status, ""], t = totais(ev), itens = ev.itens || [];
    dlg.el.querySelector(".dlg-title").textContent = ev.nome;
    dlg.el.querySelector(".dlg-eyebrow").textContent = `Evento · ${fmtData(ev.data)}`;
    const acoes = {
      planejado: `<button class="btn btn-primary btn-sm" type="button" data-acao="saida">${ic("arrow-up-right")}Separar itens (saída)</button><button class="btn btn-ghost btn-sm" type="button" data-acao="editar">${ic("pencil")}Editar</button><button class="btn btn-ghost btn-sm" type="button" data-acao="cancelar">${ic("x")}Cancelar evento</button>`,
      em_andamento: `<button class="btn btn-primary btn-sm" type="button" data-acao="retorno">${ic("clipboard-check")}Conferir retorno</button><button class="btn btn-secondary btn-sm" type="button" data-acao="saida">${ic("plus")}Mais itens</button><button class="btn btn-ghost btn-sm" type="button" data-acao="imprimir">${ic("printer")}Relatório</button><button class="btn btn-ghost btn-sm" type="button" data-acao="editar">${ic("pencil")}Editar</button>`,
      concluido: `<button class="btn btn-secondary btn-sm" type="button" data-acao="imprimir">${ic("printer")}Imprimir relatório</button>`,
      cancelado: ""
    }[ev.status] || "";
    corpo.innerHTML = `
      <div class="row" style="flex-wrap:wrap;gap:6px"><span class="badge ${cls}">${rot}</span>${ev.local ? `<span class="badge badge-outline">${ic("map-pin")}${esc(ev.local)}</span>` : ""}${ev.responsavel ? `<span class="badge badge-outline">${ic("user")}${esc(ev.responsavel)}</span>` : ""}</div>
      ${itens.length ? `<div class="stats"><div><span>Saíram</span><b>${fmtNum(t.saiu)}</b></div><div><span>Voltaram</span><b>${ev.status === "concluido" ? fmtNum(t.voltou) : "—"}</b></div><div><span>Perdas</span><b ${t.perdas ? 'style="color:var(--danger)"' : ""}>${ev.status === "concluido" ? fmtNum(t.perdas) : "—"}</b></div></div>` : ""}
      ${acoes ? `<div class="row" style="flex-wrap:wrap">${acoes}</div>` : ""}
      ${ev.status === "planejado" ? `<div class="aviso info">${ic("info")}<span>Use <b>Separar itens</b> para registrar a saída. Os itens ficam ligados a este evento e aparecem aqui para a conferência na volta.</span></div>` : ""}
      ${itens.length ? `<section class="card table-card"><div class="table-scroll"><table class="tbl"><thead><tr><th>Item</th><th>Origem</th><th class="num">Saiu</th>${ev.status === "concluido" ? '<th class="num">Voltou</th><th class="num">Quebrou</th><th class="num">Perdeu</th><th class="num">Consumido</th>' : ""}</tr></thead><tbody>${itens.map(x => `<tr>
          <td><div class="cell-main">${esc(x.itemNome)}</div><div class="cell-sub">${esc(MODULOS[x.modulo]?.titulo || "")}${(x.lotes || []).some(l => l.validade) ? ` · ${(x.lotes || []).filter(l => l.validade).map(l => `${fmtData(l.validade)}: ${fmtNum(l.quantidade)}`).join(", ")}` : ""}</div></td>
          <td class="nowrap">${esc(x.origem || "—")}</td><td class="num">${fmtNum(x.saiu)} <span class="muted small">${esc(x.unidade || "un")}</span></td>
          ${ev.status === "concluido" ? `<td class="num">${fmtNum(x.voltou)}</td><td class="num" ${numero(x.quebrou) ? 'style="color:var(--danger)"' : ""}>${fmtNum(x.quebrou)}</td><td class="num" ${numero(x.perdeu) ? 'style="color:var(--danger)"' : ""}>${fmtNum(x.perdeu)}</td><td class="num">${fmtNum(x.consumiu)}</td>` : ""}</tr>`).join("")}</tbody></table></div></section>` : ""}
      <section class="card"><div class="card-body"><dl class="kv">
        <dt>Data</dt><dd>${fmtData(ev.data)}</dd><dt>Onde acontece</dt><dd>${esc(ev.local || "—")}</dd><dt>Responsável</dt><dd>${esc(ev.responsavel || "—")}</dd>
        <dt>Guias</dt><dd class="mono">${esc((ev.guias || []).join(", ") || "—")}</dd><dt>Observação</dt><dd>${esc(ev.observacao || "—")}</dd>
        ${ev.observacaoRetorno ? `<dt>Na volta</dt><dd>${esc(ev.observacaoRetorno)}</dd>` : ""}
      </dl></div></section>`;
    icones();
  }

  corpo.addEventListener("click", async e => {
    const b = e.target.closest("[data-acao]"); if (!b) return;
    const ev = evento(id); if (!ev) return;
    if (b.dataset.acao === "saida") return abrirMovimentacao({ tipo: "saida", eventoId: id });
    if (b.dataset.acao === "editar") return formEvento(ev);
    if (b.dataset.acao === "retorno") return conferir(ev);
    if (b.dataset.acao === "imprimir") return imprimirRelatorioEvento(ev);
    if (b.dataset.acao === "cancelar") {
      if (!await confirmar({ titulo: `Cancelar "${esc(ev.nome)}"?`, mensagem: "O evento fica no histórico como cancelado.", confirmar: "Cancelar evento", perigo: true })) return;
      try { await cancelarEvento(id); toast("Evento cancelado."); } catch (err) { erro(err); }
    }
  });
  render();
  return dlg;
}

// Conferência do retorno: o que voltou, quebrou ou se perdeu; o resto conta como consumido.
function conferir(ev) {
  const linhas = (ev.itens || []).map(x => ({ modulo: x.modulo, itemId: x.itemId, voltou: MODULOS[x.modulo]?.perecivel ? 0 : numero(x.saiu), quebrou: 0, perdeu: 0 }));
  const dlg = abrir({
    tipo: "sheet", classe: "lg", eyebrow: ev.nome, titulo: "Conferir retorno",
    sub: "Para cada item, informe quanto voltou, quebrou ou se perdeu. O que sobrar conta como consumido (bebidas abertas, descartáveis).",
    corpo: `<div class="row" style="margin-bottom:12px;flex-wrap:wrap"><button class="btn btn-secondary btn-sm" type="button" data-tudo>${ic("check-check")}Tudo voltou</button><button class="btn btn-ghost btn-sm" type="button" data-nada>Nada voltou</button></div>
      <div class="linhas" id="cr-linhas"></div>
      <div class="field" style="margin-top:16px"><label for="cr-obs">Observação sobre o retorno</label><textarea class="textarea" id="cr-obs" placeholder="Ex.: duas taças quebraram na desmontagem"></textarea></div>`,
    rodape: `<div class="resumo-mov esq" id="cr-resumo"></div><button class="btn btn-secondary" type="button" data-fechar>Cancelar</button><button class="btn btn-primary" type="button" id="cr-ok">${ic("clipboard-check")}Concluir conferência</button>`
  });
  const $ = s => dlg.el.querySelector(s);
  const render = () => {
    $("#cr-linhas").innerHTML = (ev.itens || []).map((x, i) => {
      const l = linhas[i], resto = numero(x.saiu) - numero(l.voltou) - numero(l.quebrou) - numero(l.perdeu);
      return `<div class="conf-linha ${resto < 0 ? "erro" : ""}">
        <div class="grow"><div class="cell-main">${esc(x.itemNome)}</div><div class="cell-sub">Saíram ${fmtNum(x.saiu)} ${esc(x.unidade || "un")} · ${esc(x.origem || "")}</div>
          <div class="hint ${resto < 0 ? "erro" : ""}" data-resto="${i}">${resto < 0 ? `A soma passa de ${fmtNum(x.saiu)}.` : resto ? `${fmtNum(resto)} consumido${resto > 1 ? "s" : ""}` : "Conferido"}</div></div>
        ${[["voltou", "Voltou"], ["quebrou", "Quebrou"], ["perdeu", "Perdeu"]].map(([c, r]) => `<label class="field conf-campo"><span class="label">${r}</span><input class="input mono" type="number" min="0" max="${numero(x.saiu)}" data-i="${i}" data-c="${c}" value="${l[c]}" /></label>`).join("")}
      </div>`;
    }).join("");
    resumo();
  };
  const resumo = () => {
    const t = linhas.reduce((s, l) => ({ v: s.v + numero(l.voltou), p: s.p + numero(l.quebrou) + numero(l.perdeu) }), { v: 0, p: 0 });
    $("#cr-resumo").innerHTML = `<span><b>${fmtNum(t.v)}</b> voltam ao estoque</span>${t.p ? `<span><b style="color:var(--danger)">${fmtNum(t.p)}</b> perdas</span>` : ""}`;
  };
  $("#cr-linhas").addEventListener("input", e => {
    const i = Number(e.target.dataset.i); if (Number.isNaN(i)) return;
    linhas[i][e.target.dataset.c] = numero(e.target.value);
    const x = ev.itens[i], l = linhas[i], resto = numero(x.saiu) - l.voltou - l.quebrou - l.perdeu, h = dlg.el.querySelector(`[data-resto="${i}"]`);
    h.className = `hint ${resto < 0 ? "erro" : ""}`;
    h.textContent = resto < 0 ? `A soma passa de ${fmtNum(x.saiu)}.` : resto ? `${fmtNum(resto)} consumido${resto > 1 ? "s" : ""}` : "Conferido";
    e.target.closest(".conf-linha").classList.toggle("erro", resto < 0);
    resumo();
  });
  dlg.el.querySelector("[data-tudo]").addEventListener("click", () => { linhas.forEach((l, i) => { l.voltou = numero(ev.itens[i].saiu); l.quebrou = 0; l.perdeu = 0; }); render(); });
  dlg.el.querySelector("[data-nada]").addEventListener("click", () => { linhas.forEach(l => { l.voltou = 0; }); render(); });
  $("#cr-ok").addEventListener("click", e => ocupado(e.currentTarget, async () => {
    try {
      const final = await conferirRetorno(ev.id, linhas, $("#cr-obs").value);
      dlg.fechar();
      toast(final.guiaRetorno ? `Retorno conferido · guia nº ${final.guiaRetorno}.` : "Retorno conferido.", "sucesso", { acao: "Imprimir relatório", onAcao: () => imprimirRelatorioEvento(final), duracao: 9000 });
    } catch (err) { erro(err, "Não foi possível concluir a conferência."); }
  }, "Concluindo…"));
  render();
}
