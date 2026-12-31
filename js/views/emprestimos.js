// Empréstimos de materiais e de bens patrimoniais.
import { MODULOS, statusEmprestimo } from "../modulos.js";
import { state } from "../store.js";
import { esc, norm, numero, fmtNum, fmtData, diasAte } from "../util.js";
import { ic, icones, confirmar, toast, erro, vazio } from "../ui.js";
import { devolverEmprestimo } from "../ops.js";
import { formEmprestimo } from "./formularios.js";

export function montar(el, params) {
  let filtro = params.filtro || "ativos", busca = "";
  el.innerHTML = `
    <div class="page-head"><div><h1 class="page-title">Empréstimos</h1><p class="page-sub">Itens que saíram por um tempo e precisam voltar.</p></div>
      <div class="page-actions"><button class="btn btn-primary" type="button" data-acao="novo">${ic("plus")}Novo empréstimo</button></div></div>
    <div class="grid-kpi" id="emp-kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))"></div>
    <div class="toolbar"><label class="input-icon"><span class="sr-only">Buscar</span>${ic("search")}<input class="input" type="search" id="emp-busca" placeholder="Item, responsável, setor…" /></label><div class="chips" id="emp-chips"></div></div>
    <div class="card table-card" id="emp-corpo"></div>`;
  el.querySelector("#emp-busca").addEventListener("input", e => { busca = e.target.value; render(); });

  function render() {
    const todos = state.emprestimos, ativos = todos.filter(e => e.status !== "devolvido"), atrasados = ativos.filter(e => statusEmprestimo(e) === "atrasado");
    el.querySelector("#emp-kpis").innerHTML = [
      ["Ativos", ativos.length, `${fmtNum(ativos.reduce((s, e) => s + numero(e.quantidade), 0))} unidades fora`, "handshake"],
      ["Atrasados", atrasados.length, atrasados.length ? "passaram da data prevista" : "nenhum atraso", "calendar-x"],
      ["Devolvidos", todos.length - ativos.length, "no histórico", "circle-check"]
    ].map(([r, v, s, i]) => `<div class="card kpi"><div class="kpi-top">${r}${ic(i)}</div><div class="kpi-value" ${r === "Atrasados" && v ? 'style="color:var(--danger)"' : ""}>${fmtNum(v)}</div><div class="kpi-foot">${s}</div></div>`).join("");
    const contagem = { ativos: ativos.length, atrasados: atrasados.length, devolvidos: todos.length - ativos.length, todos: todos.length };
    el.querySelector("#emp-chips").innerHTML = [["ativos", "Ativos"], ["atrasados", "Atrasados"], ["devolvidos", "Devolvidos"], ["todos", "Todos"]].map(([v, r]) => `<button type="button" class="chip ${filtro === v ? "ativo" : ""}" data-filtro="${v}">${r}<span class="count">${contagem[v]}</span></button>`).join("");
    const termo = norm(busca);
    const lista = todos.filter(e => {
      const s = statusEmprestimo(e);
      if (filtro === "ativos" && s === "devolvido") return false;
      if (filtro === "atrasados" && s !== "atrasado") return false;
      if (filtro === "devolvidos" && s !== "devolvido") return false;
      return !termo || [e.itemNome, e.responsavel, e.setor, e.finalidade, e.tombamento].some(v => norm(v).includes(termo));
    });
    el.querySelector("#emp-corpo").innerHTML = lista.length ? `<div class="table-scroll"><table class="tbl cartoes"><thead><tr><th>Item</th><th>Com quem está</th><th>Saída</th><th>Devolução</th><th class="col-acoes"></th></tr></thead><tbody>${lista.map(e => {
      const s = statusEmprestimo(e), d = diasAte(e.previsaoDevolucao), mod = MODULOS[e.modulo === "patrimonio" ? "patrimonio" : "materiais"];
      const prazo = s === "devolvido" ? `<span class="badge badge-ok">${ic("check")}Devolvido em ${fmtData(e.devolvidoEm)}</span>` : s === "atrasado" ? `<span class="badge badge-danger">Atrasado ${Math.abs(d)} ${Math.abs(d) === 1 ? "dia" : "dias"}</span>` : `<span class="badge ${d <= 1 ? "badge-warn" : "badge-outline"}">${d === 0 ? "Hoje" : d === 1 ? "Amanhã" : fmtData(e.previsaoDevolucao)}</span>`;
      return `<tr>
        <td class="col-main"><div class="cell-main">${esc(e.itemNome)}</div><div class="cell-sub">${esc(mod.titulo)}${e.tombamento ? ` · <span class="mono">${esc(e.tombamento)}</span>` : ` · ${fmtNum(e.quantidade)} ${esc(e.unidade || "un")}`}${e.finalidade ? ` · ${esc(e.finalidade)}` : ""}</div>
          <div class="cell-meta so-mobile">${esc(e.responsavel)} (${esc(e.setor)})<span class="sep-dot">·</span>${prazo}</div>${s !== "devolvido" ? `<button class="btn btn-secondary btn-sm so-mobile" type="button" data-devolver="${e.id}" style="margin-top:8px">${ic("undo-2")}Registrar devolução</button>` : ""}</td>
        <td data-label="Com"><div>${esc(e.responsavel)}</div><div class="cell-sub">${esc(e.setor)}${e.contato ? ` · ${esc(e.contato)}` : ""}</div></td>
        <td data-label="Saída" class="nowrap">${fmtData(e.criadoEm)}</td>
        <td data-label="Devolução">${prazo}</td>
        <td class="col-acoes so-desktop">${s !== "devolvido" ? `<button class="btn btn-secondary btn-sm" type="button" data-devolver="${e.id}">${ic("undo-2")}Registrar devolução</button>` : ""}</td></tr>`;
    }).join("")}</tbody></table></div>`
      : vazio({ icone: "handshake", titulo: filtro === "ativos" ? "Nenhum empréstimo ativo" : "Nenhum empréstimo aqui", texto: "Registre quando um material ou bem sair por um tempo, com o responsável e a data de devolução." });
    icones();
  }

  el.addEventListener("click", async e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.acao === "novo") return formEmprestimo();
    if (b.dataset.filtro) { filtro = b.dataset.filtro; return render(); }
    if (b.dataset.devolver) {
      const emp = state.emprestimos.find(x => x.id === b.dataset.devolver); if (!emp) return;
      if (!await confirmar({ titulo: "Registrar devolução?", mensagem: `${emp.tombamento ? `O bem ${esc(emp.tombamento)} volta` : `${fmtNum(emp.quantidade)} ${esc(emp.unidade || "un")} de "${esc(emp.itemNome)}" voltam`} para o acervo.`, confirmar: "Registrar devolução" })) return;
      try { await devolverEmprestimo(emp.id); toast("Devolução registrada."); } catch (err) { erro(err); }
    }
  });
  render();
  return { atualizar: ch => { if (ch.has("emprestimos")) render(); } };
}
