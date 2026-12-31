// Lista de bens patrimoniais (um registro por tombamento).
import { MODULOS, SITUACOES } from "../modulos.js";
import { state, itens, item, categorias, locais, corCategoria, disponivel } from "../store.js";
import { esc, norm, fmtNum, plural, ordenarPt } from "../util.js";
import { ic, icones, menu, vazio, opcoes, toast, erro, ocupado } from "../ui.js";
import { criarCategoriasPadrao } from "../ops.js";
import { formBem } from "./formularios.js";
import { abrirDetalhe, SITUACAO_CLASSE } from "./detalhe.js";
import { acoesBem } from "./acoes-bem.js";
import { avisoRegras } from "./estoque.js";

const POR_PAGINA = 50;

export function montar(el, params) {
  const f = { busca: params.busca || "", categoria: params.categoria || "", local: params.local || "", situacao: params.situacao || "ativos" };
  const ordem = { campo: "tombamento", dir: 1 };
  let pagina = 0;
  el.innerHTML = `
    <div class="page-head"><div><h1 class="page-title">Bens patrimoniais</h1><p class="page-sub" id="p-resumo">&nbsp;</p></div>
      <div class="page-actions"><button class="btn btn-primary" type="button" data-acao="novo">${ic("plus")}Cadastrar bem</button></div></div>
    <div id="p-aviso"></div>
    <div class="toolbar">
      <label class="input-icon"><span class="sr-only">Buscar</span>${ic("search")}<input class="input" type="search" id="p-busca" placeholder="Tombamento, descrição, série, responsável…" value="${esc(f.busca)}" /></label>
      <select class="select" id="p-cat" aria-label="Categoria"></select>
      <select class="select" id="p-local" aria-label="Local"></select>
    </div>
    <div class="chips" id="p-sit" style="width:fit-content;max-width:100%;overflow-x:auto"></div>
    <div class="card table-card"><div class="table-scroll"><table class="tbl cartoes"><thead id="p-thead"></thead><tbody id="p-tbody"></tbody></table></div><div id="p-vazio"></div><div class="table-foot" id="p-foot"></div></div>`;

  let t; el.querySelector("#p-busca").addEventListener("input", e => { clearTimeout(t); t = setTimeout(() => { f.busca = e.target.value; pagina = 0; render(); }, 150); });
  el.querySelector("#p-cat").addEventListener("change", e => { f.categoria = e.target.value; pagina = 0; render(); });
  el.querySelector("#p-local").addEventListener("change", e => { f.local = e.target.value; pagina = 0; render(); });

  function lista() {
    const termo = norm(f.busca);
    return itens("patrimonio").filter(b => {
      if (f.situacao === "ativos" && b.situacao === "Baixado") return false;
      if (f.situacao !== "ativos" && f.situacao !== "todos" && b.situacao !== f.situacao) return false;
      if (f.categoria && norm(b.categoria) !== norm(f.categoria)) return false;
      if (f.local && norm(b.localizacao) !== norm(f.local)) return false;
      if (termo && ![b.tombamento, b.descricao, b.marca, b.modelo, b.numeroSerie, b.responsavel, b.localizacao].some(v => norm(v).includes(termo))) return false;
      return true;
    }).sort((a, b) => ordem.dir * ordenarPt(a[ordem.campo] || "", b[ordem.campo] || ""));
  }

  function render() {
    const todos = itens("patrimonio"), l = lista(), pag = l.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA);
    const carregando = state.status.patrimonio === "carregando" || state.status.patrimonio === undefined;
    el.querySelector("#p-aviso").innerHTML = disponivel("patrimonio") ? "" : avisoRegras(MODULOS.patrimonio);
    const ativos = todos.filter(b => b.situacao !== "Baixado");
    el.querySelector("#p-resumo").textContent = carregando ? "Carregando…" : `${plural(ativos.length, "bem ativo", "bens ativos")} · ${fmtNum(todos.filter(b => b.situacao === "Em manutenção").length)} em manutenção · ${fmtNum(todos.filter(b => b.situacao === "Emprestado").length)} emprestados`;
    el.querySelector("#p-cat").innerHTML = opcoes(categorias("patrimonio").map(c => c.nome), f.categoria, "Todas as categorias");
    el.querySelector("#p-local").innerHTML = opcoes(locais("patrimonio").map(x => x.nome), f.local, "Todos os locais");
    const chips = [["ativos", "Ativos", ativos.length], ...SITUACOES.map(s => [s, s, todos.filter(b => b.situacao === s).length]), ["todos", "Todos", todos.length]];
    el.querySelector("#p-sit").innerHTML = chips.map(([v, r, n]) => `<button type="button" class="chip ${f.situacao === v ? "ativo" : ""}" data-sit="${esc(v)}">${esc(r)}<span class="count">${n}</span></button>`).join("");
    const seta = c => ordem.campo === c ? ic(ordem.dir > 0 ? "chevron-up" : "chevron-down") : "";
    const th = (c, r) => `<th><button type="button" class="row" data-ordem="${c}" style="gap:4px">${r}${seta(c)}</button></th>`;
    el.querySelector("#p-thead").innerHTML = `<tr>${th("tombamento", "Tombamento")}${th("descricao", "Descrição")}${th("categoria", "Categoria")}${th("localizacao", "Local")}${th("responsavel", "Responsável")}<th>Estado</th><th>Situação</th><th class="col-acoes"><span class="sr-only">Ações</span></th></tr>`;
    el.querySelector("#p-tbody").innerHTML = pag.map(b => `<tr>
      <td class="mono nowrap" data-label="Tombamento">${esc(b.tombamento)}</td>
      <td class="col-main"><div class="item-cell"><span class="foto-thumb ${b.foto ? "" : "vazia"}">${b.foto ? `<img src="${esc(b.foto)}" alt="" loading="lazy" />` : ic("landmark")}</span><div class="grow"><button type="button" class="item-link" data-abrir="${b.id}">${esc(b.descricao)}</button>${b.marca || b.modelo ? `<div class="cell-sub truncate">${esc([b.marca, b.modelo].filter(Boolean).join(" · "))}</div>` : ""}
        <div class="cell-meta so-mobile"><span class="mono">${esc(b.tombamento)}</span><span class="sep-dot">·</span>${esc(b.localizacao || "—")}<span class="sep-dot">·</span><span class="badge ${SITUACAO_CLASSE[b.situacao] || ""}">${esc(b.situacao || "Em uso")}</span></div></div></div></td>
      <td data-label="Categoria"><span class="tag-cat"><span class="dot" style="background:${esc(corCategoria("patrimonio", b.categoria))}"></span>${esc(b.categoria || "Sem categoria")}</span></td>
      <td data-label="Local" class="nowrap">${esc(b.localizacao || "—")}</td>
      <td data-label="Responsável" class="truncate">${esc(b.responsavel || "—")}</td>
      <td data-label="Estado">${esc(b.estado || "—")}</td>
      <td data-label="Situação"><span class="badge ${SITUACAO_CLASSE[b.situacao] || ""}">${esc(b.situacao || "Em uso")}</span></td>
      <td class="col-acoes"><button class="btn btn-ghost btn-icon btn-sm" type="button" data-menu="${b.id}" aria-label="Ações do bem ${esc(b.tombamento)}">${ic("ellipsis")}</button></td></tr>`).join("");
    const semCats = !state.categorias.some(c => c.modulo === "patrimonio");
    el.querySelector("#p-vazio").innerHTML = l.length ? "" : carregando ? `<div class="card-body">${'<div class="skeleton" style="height:14px;margin:10px 0"></div>'.repeat(5)}</div>`
      : todos.length ? vazio({ icone: "search-x", titulo: "Nenhum bem encontrado", texto: "Nenhum bem corresponde aos filtros." })
      : vazio({ icone: "landmark", titulo: "Nenhum bem cadastrado", texto: "Cadastre cada bem com o número da plaqueta de tombamento. O sistema não aceita tombamento repetido.",
          acao: `${semCats ? `<button class="btn btn-secondary" type="button" data-acao="cats">${ic("tags")}Criar categorias sugeridas</button> ` : ""}<button class="btn btn-primary" type="button" data-acao="novo">${ic("plus")}Cadastrar bem</button>` });
    const total = Math.ceil(l.length / POR_PAGINA);
    el.querySelector("#p-foot").innerHTML = l.length > POR_PAGINA ? `<span>${pagina * POR_PAGINA + 1}–${Math.min(l.length, (pagina + 1) * POR_PAGINA)} de ${fmtNum(l.length)}</span><span class="pager"><button class="btn btn-ghost btn-sm" type="button" data-pag="-1" ${pagina === 0 ? "disabled" : ""}>${ic("chevron-left")}Anterior</button><button class="btn btn-ghost btn-sm" type="button" data-pag="1" ${pagina >= total - 1 ? "disabled" : ""}>Próxima${ic("chevron-right")}</button></span>` : l.length ? `<span>${plural(l.length, "bem", "bens")}</span>` : "";
    el.querySelector("#p-foot").classList.toggle("hidden", !l.length);
    icones();
  }

  el.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.acao === "novo") return formBem();
    if (b.dataset.acao === "cats") return ocupado(b, async () => { try { await criarCategoriasPadrao("patrimonio"); toast("Categorias criadas."); } catch (err) { erro(err); } }, "Criando…");
    if (b.dataset.sit) { f.situacao = b.dataset.sit; pagina = 0; return render(); }
    if (b.dataset.ordem) { ordem.dir = ordem.campo === b.dataset.ordem ? -ordem.dir : 1; ordem.campo = b.dataset.ordem; return render(); }
    if (b.dataset.pag) { pagina += Number(b.dataset.pag); return render(); }
    if (b.dataset.abrir) return abrirDetalhe("patrimonio", b.dataset.abrir);
    if (b.dataset.menu) return menu(b, [{ rotulo: "Ver ficha e histórico", icone: "panel-right-open", acao: () => abrirDetalhe("patrimonio", b.dataset.menu) }, "-", ...acoesBem(item("patrimonio", b.dataset.menu))]);
  });

  render();
  return { atualizar: render };
}
