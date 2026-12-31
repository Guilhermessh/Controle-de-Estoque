// Busca global (Ctrl K): páginas, ações e itens de todos os estoques.
import { MODULOS } from "../modulos.js";
import { itens } from "../store.js";
import { esc, norm, fmtNum } from "../util.js";
import { ic, icones } from "../ui.js";
import { navegar } from "../nav.js";
import { abrirDetalhe } from "./detalhe.js";
import { abrirMovimentacao } from "./nova-movimentacao.js";
import { formItem, formBem, formEmprestimo, formEvento } from "./formularios.js";
import { exportarExcel } from "../export.js";

const PAGINAS = [
  ["Visão geral", "layout-dashboard", ""], ["Materiais", "package", "materiais"], ["Bebidas", "wine", "bebidas"],
  ["Patrimônio", "landmark", "patrimonio"], ["Movimentações", "history", "movimentacoes"], ["Guias", "file-text", "movimentacoes?aba=guias"],
  ["Eventos", "calendar-days", "eventos"], ["Empréstimos", "handshake", "emprestimos"], ["Inventário", "clipboard-list", "inventario"],
  ["Categorias", "tags", "categorias"], ["Locais", "map-pin", "locais"]
];
const ACOES = [
  ["Nova movimentação", "arrow-right-left", () => abrirMovimentacao()],
  ["Registrar saída para evento", "arrow-up-right", () => abrirMovimentacao({ tipo: "saida" })],
  ["Registrar entrada", "arrow-down-left", () => abrirMovimentacao({ tipo: "entrada" })],
  ["Transferir de local", "arrow-right-left", () => abrirMovimentacao({ tipo: "transferencia" })],
  ["Cadastrar material", "plus", () => formItem("materiais")],
  ["Cadastrar bebida", "plus", () => formItem("bebidas")],
  ["Novo evento", "calendar-plus", () => formEvento(null, id => navegar("eventos", { evento: id }))],
  ["Cadastrar bem patrimonial", "plus", () => formBem()],
  ["Novo empréstimo", "handshake", () => formEmprestimo()],
  ["Exportar Excel", "file-spreadsheet", () => exportarExcel()],
  ["Alternar tema claro/escuro", "moon", () => document.getElementById("theme-toggle")?.click()]
];

let aberto = null;
export function abrirComandos() {
  if (aberto) return;
  const dlg = document.createElement("dialog");
  dlg.className = "modal cmd";
  dlg.innerHTML = `<div class="cmd-input">${ic("search")}<input type="text" placeholder="Buscar item, página ou ação…" aria-label="Buscar" autocomplete="off" /><kbd>Esc</kbd></div><div class="cmd-list" role="listbox"></div>`;
  document.body.appendChild(dlg);
  aberto = dlg;
  const input = dlg.querySelector("input"), listaEl = dlg.querySelector(".cmd-list");
  let opcoes = [], ativo = 0;
  const fechar = () => { dlg.close(); dlg.remove(); aberto = null; };

  function render() {
    const termo = norm(input.value);
    const paginas = PAGINAS.filter(([r]) => !termo || norm(r).includes(termo)).map(([r, i, rota]) => ({ grupo: "Páginas", rotulo: r, icone: i, meta: "", acao: () => { const [n, q] = rota.split("?"); navegar(n, q ? Object.fromEntries(new URLSearchParams(q)) : undefined); } }));
    const acoes = ACOES.filter(([r]) => !termo || norm(r).includes(termo)).map(([r, i, fn]) => ({ grupo: "Ações", rotulo: r, icone: i, meta: "", acao: fn }));
    const encontrados = termo.length < 2 ? [] : Object.values(MODULOS).flatMap(m => itens(m.id).map(i => ({ m, i })))
      .filter(({ i }) => [i.nome, i.descricao, i.tombamento, i.categoria, i.localizacao, i.marca].some(v => norm(v).includes(termo)))
      .slice(0, 25)
      .map(({ m, i }) => ({ grupo: "Itens", rotulo: m.unico ? `${i.tombamento} · ${i.descricao}` : i.nome, icone: m.icone, meta: m.unico ? `${i.localizacao || ""} · ${i.situacao || ""}` : `${m.titulo} · ${i.localizacao || "—"} · ${fmtNum(i.quantidade)} ${i.unidade || "un"}`, acao: () => abrirDetalhe(m.id, i.id) }));
    opcoes = termo ? [...encontrados, ...acoes, ...paginas] : [...acoes.slice(0, 5), ...paginas];
    ativo = Math.min(ativo, Math.max(0, opcoes.length - 1));
    let grupo = "";
    listaEl.innerHTML = opcoes.length ? opcoes.map((o, k) => {
      const cab = o.grupo !== grupo ? `<div class="cmd-group">${o.grupo}</div>` : "";
      grupo = o.grupo;
      return `${cab}<button type="button" class="cmd-item ${k === ativo ? "ativo" : ""}" data-k="${k}" role="option">${ic(o.icone)}<span class="truncate">${esc(o.rotulo)}</span>${o.meta ? `<span class="meta truncate">${esc(o.meta)}</span>` : ""}</button>`;
    }).join("") : `<div class="cmd-vazio">Nada encontrado para "${esc(input.value)}".</div>`;
    icones();
  }
  const escolher = k => { const o = opcoes[k]; if (!o) return; fechar(); o.acao(); };
  input.addEventListener("input", () => { ativo = 0; render(); });
  input.addEventListener("keydown", e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault(); ativo = (ativo + (e.key === "ArrowDown" ? 1 : -1) + opcoes.length) % Math.max(1, opcoes.length);
      listaEl.querySelectorAll(".cmd-item").forEach((b, i) => b.classList.toggle("ativo", i === ativo));
      listaEl.querySelector(".cmd-item.ativo")?.scrollIntoView({ block: "nearest" });
    }
    if (e.key === "Enter") { e.preventDefault(); escolher(ativo); }
  });
  listaEl.addEventListener("click", e => { const b = e.target.closest("[data-k]"); if (b) escolher(Number(b.dataset.k)); });
  dlg.addEventListener("cancel", e => { e.preventDefault(); fechar(); });
  dlg.addEventListener("click", e => { if (e.target === dlg) fechar(); });
  dlg.showModal();
  render();
  input.focus();
}
