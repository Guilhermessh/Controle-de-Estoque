// Histórico de movimentações e guias.
import { MODULOS, TIPOS_MOV, tipoMov, moduloMov } from "../modulos.js";
import { state, movimentacoes, carregarMaisMov, item } from "../store.js";
import { esc, norm, numero, fmtNum, fmtHora, fmtDiaLongo, fmtDataHora, isoDia, plural, toMillis } from "../util.js";
import { ic, icones, menu, toast, erro, confirmar, vazio, opcoes, ocupado } from "../ui.js";
import { estornar, podeEstornar } from "../ops.js";
import { abrirMovimentacao } from "./nova-movimentacao.js";
import { abrirDetalhe } from "./detalhe.js";
import { verGuia, imprimirGuia } from "./guia.js";
import { exportarMovimentacoes } from "../export.js";

const GRUPOS_TIPO = [
  ["", "Todos os tipos"], ["entrada", "Entradas"], ["saida", "Saídas"], ["transferencia", "Transferências"], ["ajuste", "Ajustes"],
  ["emprestimo|devolucao", "Empréstimos e devoluções"], ["cadastro|exclusao", "Cadastros e exclusões"], ["manutencao|baixa", "Manutenção e baixa"], ["estorno", "Estornos"]
];
const PERIODOS = [["7", "7 dias"], ["30", "30 dias"], ["90", "90 dias"], ["", "Tudo"]];
const LIMITE_TELA = 500;

export function montar(el, params) {
  const f = { busca: params.busca || "", modulo: params.modulo || "", tipo: params.tipo || "", periodo: params.periodo ?? "30" };
  let aba = params.aba === "guias" ? "guias" : "lancamentos";
  el.innerHTML = `
    <div class="page-head"><div><h1 class="page-title">Movimentações</h1><p class="page-sub">Tudo o que entrou, saiu ou mudou de lugar, com quem registrou.</p></div>
      <div class="page-actions"><button class="btn btn-secondary" type="button" data-acao="exportar">${ic("file-spreadsheet")}Exportar o filtro</button><button class="btn btn-primary" type="button" data-acao="nova">${ic("plus")}Nova movimentação</button></div></div>
    <div class="tabs" role="tablist"><button class="tab" type="button" data-aba="lancamentos">${ic("history")}Lançamentos</button><button class="tab" type="button" data-aba="guias">${ic("file-text")}Guias<span class="count" id="m-nguias"></span></button></div>
    <div id="m-filtros" class="toolbar">
      <label class="input-icon"><span class="sr-only">Buscar</span>${ic("search")}<input class="input" type="search" id="m-busca" placeholder="Buscar item, motivo, evento, guia…" value="${esc(f.busca)}" /></label>
      <select class="select" id="m-modulo" aria-label="Estoque">${opcoes([["", "Todos os estoques"], ...Object.values(MODULOS).map(m => [m.id, m.titulo])], f.modulo)}</select>
      <select class="select" id="m-tipo" aria-label="Tipo">${opcoes(GRUPOS_TIPO, f.tipo)}</select>
      <div class="chips" id="m-periodo"></div>
    </div>
    <div class="card table-card" id="m-corpo"></div>`;

  let t; el.querySelector("#m-busca").addEventListener("input", e => { clearTimeout(t); t = setTimeout(() => { f.busca = e.target.value; render(); }, 150); });
  el.querySelector("#m-modulo").addEventListener("change", e => { f.modulo = e.target.value; render(); });
  el.querySelector("#m-tipo").addEventListener("change", e => { f.tipo = e.target.value; render(); });

  function filtradas() {
    const termo = norm(f.busca), tipos = f.tipo ? f.tipo.split("|") : null;
    const desde = f.periodo ? Date.now() - Number(f.periodo) * 86400000 : 0;
    return movimentacoes().filter(m => {
      if (f.modulo && moduloMov(m) !== f.modulo) return false;
      if (tipos && !tipos.includes(tipoMov(m))) return false;
      if (desde && m.criadoEm && toMillis(m.criadoEm) < desde) return false;
      if (termo && ![m.itemNome, m.motivo, m.evento, m.guiaNumero, m.origem, m.destino, m.usuarioEmail, m.documento, m.responsavel, m.tombamento].some(v => norm(v).includes(termo))) return false;
      return true;
    });
  }

  function linha(m) {
    const tipo = tipoMov(m), tp = TIPOS_MOV[tipo] || TIPOS_MOV.ajuste, v = numero(m.variacao), mod = MODULOS[moduloMov(m)];
    const estornado = state.movRecentes.concat(state.movAntigas).some(x => x.estornoDe === m.id);
    const rota = m.destino && tipo !== "manutencao" ? `${esc(m.origem || "—")} → ${esc(m.destino)}` : esc(m.origem || "");
    const det = [rota, m.evento ? esc(m.evento) : "", m.guiaNumero ? `Guia ${esc(m.guiaNumero)}` : "", m.documento ? esc(m.documento) : ""].filter(Boolean).join(" · ");
    return `<div class="mov-row">
      <span class="tl-icon ${tp.classe}" title="${esc(tp.rotulo)}">${ic(tp.icone)}</span>
      <div class="grow ${estornado ? "estornado" : ""}"><div class="cell-main truncate">${esc(m.itemNome || "Item")}${m.tombamento ? ` <span class="mono muted small">${esc(m.tombamento)}</span>` : ""}</div><div class="cell-sub truncate">${esc(m.motivo || tp.rotulo)}${estornado ? " · estornado" : ""}${m.responsavel ? ` · ${esc(m.responsavel)}` : ""}</div></div>
      <div class="cell-sub truncate mov-detalhe" title="${esc(det.replace(/<[^>]+>/g, ""))}">${det || `<span class="muted">${esc(mod.titulo)}</span>`}</div>
      <div class="tl-qty ${v > 0 ? "pos" : v < 0 ? "neg" : ""}">${v ? `${v > 0 ? "+" : ""}${fmtNum(v)}` : esc(tp.rotulo)}<div class="tl-meta">${v ? `saldo ${fmtNum(m.saldo)} ${esc(m.unidade || "un")}` : ""}</div></div>
      <div class="cell-sub mov-user truncate" title="${esc(m.usuarioEmail || "")}">${fmtHora(m.criadoEm)}<br>${esc(String(m.usuarioEmail || "").split("@")[0])}</div>
      <button class="btn btn-ghost btn-icon btn-sm" type="button" data-menu="${m.id}" aria-label="Ações">${ic("ellipsis")}</button>
    </div>`;
  }

  function renderLancamentos() {
    const lista = filtradas(), visiveis = lista.slice(0, LIMITE_TELA);
    const carregando = state.status.movimentacoes !== "ok";
    if (!lista.length) {
      el.querySelector("#m-corpo").innerHTML = carregando ? `<div class="card-body">${'<div class="skeleton" style="height:36px;margin:8px 0"></div>'.repeat(5)}</div>`
        : vazio({ icone: "history", titulo: "Nenhuma movimentação nesse filtro", texto: f.periodo ? `Nada registrado nos últimos ${f.periodo} dias com esses filtros. Experimente o período "Tudo".` : "Nada registrado com esses filtros." }) + rodapeMais();
      return;
    }
    const dias = new Map();
    visiveis.forEach(m => { const k = m.criadoEm ? isoDia(m.criadoEm) : isoDia(); if (!dias.has(k)) dias.set(k, []); dias.get(k).push(m); });
    el.querySelector("#m-corpo").innerHTML = [...dias].map(([, ms]) => `<div class="dia-head">${esc(fmtDiaLongo(ms[0].criadoEm || new Date()))}<span>${plural(ms.length, "lançamento", "lançamentos")}</span></div>${ms.map(linha).join("")}`).join("")
      + (lista.length > LIMITE_TELA ? `<div class="table-foot">Mostrando ${fmtNum(LIMITE_TELA)} de ${fmtNum(lista.length)}. Use os filtros para achar lançamentos mais antigos.</div>` : "") + rodapeMais();
  }
  function rodapeMais() {
    return state.fimHistorico ? "" : `<div class="table-foot"><span>Os lançamentos mais antigos são carregados sob demanda.</span><button class="btn btn-secondary btn-sm" type="button" data-acao="mais">${ic("chevrons-down")}Carregar mais antigos</button></div>`;
  }

  function renderGuias() {
    const termo = norm(f.busca);
    const lista = state.guias.filter(g => (!f.modulo || (g.modulo || "") === f.modulo || (g.linhas || []).some(l => l.modulo === f.modulo)) && (!termo || [g.numero, g.motivo, g.evento, g.responsavel, g.documento, ...(g.linhas || []).map(l => l.itemNome)].some(v => norm(v).includes(termo))));
    el.querySelector("#m-corpo").innerHTML = lista.length ? `<div class="table-scroll"><table class="tbl"><thead><tr><th>Nº</th><th>Data</th><th>Tipo</th><th>Motivo e evento</th><th class="num">Itens</th><th>Registrado por</th><th class="col-acoes"></th></tr></thead><tbody>${lista.map(g => `<tr>
        <td class="mono">${esc(g.numero)}</td><td class="nowrap">${fmtDataHora(g.criadoEm)}</td><td><span class="badge">${esc(TIPOS_MOV[g.tipo]?.rotulo || g.tipo)}</span></td>
        <td><div class="cell-main truncate">${esc(g.motivo || "—")}</div>${g.evento || g.destino ? `<div class="cell-sub truncate">${esc([g.evento, g.destino ? `para ${g.destino}` : ""].filter(Boolean).join(" · "))}</div>` : ""}</td>
        <td class="num">${fmtNum(g.totalItens || (g.linhas || []).length)}</td><td class="truncate">${esc(String(g.usuarioEmail || "").split("@")[0])}</td>
        <td class="col-acoes"><button class="btn btn-ghost btn-sm" type="button" data-guia="${g.id}">${ic("eye")}Ver</button><button class="btn btn-ghost btn-icon btn-sm" type="button" data-imprimir="${g.id}" aria-label="Imprimir guia ${esc(g.numero)}">${ic("printer")}</button></td></tr>`).join("")}</tbody></table></div>`
      : vazio({ icone: "file-text", titulo: "Nenhuma guia ainda", texto: "Cada movimentação feita pelo painel \"Nova movimentação\" gera uma guia numerada para impressão e assinatura." });
  }

  function render() {
    el.querySelectorAll("[data-aba]").forEach(b => b.classList.toggle("ativo", b.dataset.aba === aba));
    el.querySelector("#m-nguias").textContent = state.guias.length || "";
    el.querySelector("#m-periodo").innerHTML = PERIODOS.map(([v, r]) => `<button type="button" class="chip ${f.periodo === v ? "ativo" : ""}" data-periodo="${v}">${r}</button>`).join("");
    el.querySelector("#m-tipo").classList.toggle("hidden", aba === "guias");
    el.querySelector("#m-periodo").classList.toggle("hidden", aba === "guias");
    aba === "guias" ? renderGuias() : renderLancamentos();
    icones();
  }

  el.addEventListener("click", async e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.aba) { aba = b.dataset.aba; return render(); }
    if (b.dataset.periodo !== undefined && b.classList.contains("chip")) { f.periodo = b.dataset.periodo; return render(); }
    if (b.dataset.acao === "nova") return abrirMovimentacao();
    if (b.dataset.acao === "exportar") return exportarMovimentacoes(filtradas(), f);
    if (b.dataset.acao === "mais") return ocupado(b, async () => { try { const n = await carregarMaisMov(); if (!n) toast("Não há lançamentos mais antigos.", "info"); } catch (err) { erro(err); } }, "Carregando…");
    if (b.dataset.guia || b.dataset.imprimir) { const g = state.guias.find(x => x.id === (b.dataset.guia || b.dataset.imprimir)); if (!g) return; return b.dataset.guia ? verGuia(g) : imprimirGuia(g); }
    if (b.dataset.menu) {
      const m = movimentacoes().find(x => x.id === b.dataset.menu); if (!m) return;
      const mod = moduloMov(m), guia = m.guiaId && state.guias.find(g => g.id === m.guiaId);
      const opcoesMenu = [];
      if (m.itemId) opcoesMenu.push({ rotulo: item(mod, m.itemId) ? "Ver item" : "Ver histórico do item", icone: "panel-right-open", acao: () => abrirDetalhe(mod, m.itemId) });
      if (guia) opcoesMenu.push({ rotulo: `Ver guia ${guia.numero}`, icone: "file-text", acao: () => verGuia(guia) });
      if (podeEstornar(m)) opcoesMenu.push("-", { rotulo: "Estornar lançamento", icone: "undo-2", perigo: true, acao: async () => {
        if (!await confirmar({ titulo: "Estornar esse lançamento?", mensagem: `Um lançamento inverso de ${fmtNum(Math.abs(numero(m.variacao)))} ${esc(m.unidade || "un")} em "${esc(m.itemNome)}" vai ser registrado. O original continua no histórico, marcado como estornado.`, confirmar: "Estornar", perigo: true })) return;
        try { await estornar(m); toast("Lançamento estornado."); } catch (err) { erro(err); }
      } });
      if (!opcoesMenu.length) opcoesMenu.push({ rotulo: "Sem ações para esse lançamento", icone: "info" });
      return menu(b, opcoesMenu);
    }
  });

  render();
  return { atualizar: ch => { if (ch.has("movimentacoes") || ch.has("guias")) render(); } };
}
