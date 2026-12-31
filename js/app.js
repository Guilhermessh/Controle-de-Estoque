// Inicialização do painel: sessão, modo de teste, menu lateral, rotas e atalhos.
import { auth } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { criarBackendFirestore } from "./backend/firestore.js";
import { criarBackendMemoria, carimbo } from "./backend/memoria.js";
import { iniciarStore, state, onChange, itens, cadastrosCarregados } from "./store.js";
import { sincronizarCadastros } from "./ops.js";
import * as eventos from "./views/eventos.js";
import * as inventario from "./views/inventario.js";
import { statusItem, statusValidade, statusEmprestimo } from "./modulos.js";
import { iniciais, esc } from "./util.js";
import { icones, ic, confirmar } from "./ui.js";
import { rotaAtual, navegar } from "./nav.js";
import * as visaoGeral from "./views/visao-geral.js";
import { criarViewEstoque } from "./views/estoque.js";
import * as patrimonio from "./views/patrimonio.js";
import * as movimentacoes from "./views/movimentacoes.js";
import * as emprestimos from "./views/emprestimos.js";
import { categoriasView, locaisView } from "./views/cadastros.js";
import { abrirMovimentacao } from "./views/nova-movimentacao.js";
import { abrirComandos } from "./views/comandos.js";
import { exportarExcel } from "./export.js";

const ROTAS = {
  "": { titulo: "Visão geral", view: visaoGeral },
  materiais: { grupo: "Estoque", titulo: "Materiais", view: criarViewEstoque("materiais") },
  bebidas: { grupo: "Estoque", titulo: "Bebidas", view: criarViewEstoque("bebidas") },
  patrimonio: { grupo: "Patrimônio", titulo: "Bens patrimoniais", view: patrimonio },
  movimentacoes: { grupo: "Operações", titulo: "Movimentações", view: movimentacoes },
  eventos: { grupo: "Operações", titulo: "Eventos", view: eventos },
  inventario: { grupo: "Operações", titulo: "Inventário", view: inventario },
  emprestimos: { grupo: "Operações", titulo: "Empréstimos", view: emprestimos },
  categorias: { grupo: "Cadastros", titulo: "Categorias", view: categoriasView },
  locais: { grupo: "Cadastros", titulo: "Locais", view: locaisView }
};

const $ = id => document.getElementById(id);
const ehDemo = new URLSearchParams(location.search).has("demo") && location.hostname !== "invcerimonial.vercel.app";
let controle = null, iniciado = false;

// Menu lateral
const navItem = (rota, icone, rotulo) => `<a class="nav-item" href="#/${rota}" data-rota="${rota}">${ic(icone)}<span>${rotulo}</span><b class="count" data-count="${rota}"></b></a>`;
const navLabel = t => `<div class="nav-label">${t}</div>`;
function montarNav() {
  $("nav").innerHTML = [
    navItem("", "layout-dashboard", "Visão geral"),
    navLabel("Estoque"),
    navItem("materiais", "package", "Materiais"),
    navItem("bebidas", "wine", "Bebidas"),
    navItem("patrimonio", "landmark", "Patrimônio"),
    navLabel("Operações"),
    navItem("movimentacoes", "history", "Movimentações"),
    navItem("eventos", "calendar-days", "Eventos"),
    navItem("emprestimos", "handshake", "Empréstimos"),
    navItem("inventario", "clipboard-list", "Inventário"),
    navLabel("Cadastros"),
    navItem("categorias", "tags", "Categorias"),
    navItem("locais", "map-pin", "Locais"),
    `<button class="nav-item" type="button" id="btn-exportar">${ic("file-spreadsheet")}<span>Exportar Excel</span></button>`
  ].join("");
  $("btn-exportar").addEventListener("click", () => exportarExcel());
}
function atualizarNav() {
  const rota = rotaAtual().nome;
  document.querySelectorAll("#nav [data-rota]").forEach(a => a.classList.toggle("ativo", a.dataset.rota === rota));
  const alerta = m => itens(m).filter(i => ["zerado", "baixo"].includes(statusItem(i)) || ["vencido", "vencendo"].includes(statusValidade(i)?.tipo)).length;
  const ativos = state.emprestimos.filter(e => e.status !== "devolvido");
  const contagens = {
    materiais: [itens("materiais").length, alerta("materiais")],
    bebidas: [itens("bebidas").length, alerta("bebidas")],
    patrimonio: [itens("patrimonio").filter(b => b.situacao !== "Baixado").length, 0],
    eventos: [state.eventos.filter(e => ["planejado", "em_andamento"].includes(e.status)).length, state.eventos.filter(e => e.status === "em_andamento").length],
    emprestimos: [ativos.length, ativos.filter(e => statusEmprestimo(e) === "atrasado").length]
  };
  document.querySelectorAll("#nav [data-count]").forEach(el => {
    const c = contagens[el.dataset.count];
    el.textContent = c && c[0] ? c[0].toLocaleString("pt-BR") : "";
    el.classList.toggle("alerta", !!(c && c[1]));
    el.title = c && c[1] ? (el.dataset.count === "eventos" ? `${c[1]} com itens fora` : `${c[1]} precisam de atenção`) : "";
  });
}
function atualizarSync() {
  const el = $("sync"), s = ehDemo ? "online" : state.sync;
  el.className = `sync ${s}`;
  $("sync-texto").textContent = ehDemo ? "Modo de teste" : { online: "Sincronizado", offline: "Sem conexão", erro: "Falha de conexão" }[s] || "Conectando…";
}

// Rotas
function rotear() {
  const { nome, params } = rotaAtual();
  const rota = ROTAS[nome] || ROTAS[""];
  controle?.desmontar?.();
  const el = $("view");
  el.innerHTML = "";
  $("crumbs").innerHTML = rota.grupo ? `<span>${esc(rota.grupo)}</span>${ic("chevron-right")}<b>${esc(rota.titulo)}</b>` : `<b>${esc(rota.titulo)}</b>`;
  document.title = `${rota.titulo} — Cerimonial da Presidência`;
  controle = rota.view.montar(el, params) || null;
  $("app").classList.remove("menu-aberto");
  $("btn-menu").setAttribute("aria-expanded", "false");
  atualizarNav();
  window.scrollTo(0, 0);
  icones();
}

// Tema e menu
function aplicarTema(tema) {
  document.documentElement.dataset.theme = tema;
  $("theme-toggle").innerHTML = ic(tema === "dark" ? "sun" : "moon");
  $("theme-toggle").setAttribute("aria-label", tema === "dark" ? "Usar tema claro" : "Usar tema escuro");
  icones();
}
export function alternarTema() {
  const tema = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  try { localStorage.setItem("invcerimonial-tema", tema); } catch (e) {}
  aplicarTema(tema);
}

function ligarControles() {
  $("theme-toggle").addEventListener("click", alternarTema);
  $("btn-nova-mov").addEventListener("click", () => abrirMovimentacao());
  $("btn-busca").addEventListener("click", () => abrirComandos());
  $("btn-menu").addEventListener("click", () => {
    const aberto = $("app").classList.toggle("menu-aberto");
    $("btn-menu").setAttribute("aria-expanded", String(aberto));
  });
  $("app").addEventListener("click", e => { if (e.target === $("app")) $("app").classList.remove("menu-aberto"); });
  $("btn-recolher").addEventListener("click", () => {
    const r = $("app").classList.toggle("recolhida");
    try { localStorage.setItem("invcerimonial-menu", r ? "recolhido" : ""); } catch (e) {}
  });
  try { if (localStorage.getItem("invcerimonial-menu") === "recolhido") $("app").classList.add("recolhida"); } catch (e) {}
  $("btn-sair").addEventListener("click", async () => { if (await confirmar({ titulo: "Sair do sistema?", mensagem: "Você vai precisar entrar de novo com e-mail e senha.", confirmar: "Sair" })) signOut(auth); });
  document.addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); abrirComandos(); }
    if (e.key === "/" && !e.target.closest("input, textarea, select, [contenteditable]") && !document.querySelector("dialog[open]")) { e.preventDefault(); abrirComandos(); }
  });
  window.addEventListener("hashchange", rotear);
}

// Início
const COLECOES = ["estoque", "bebidas", "patrimonio", "categorias", "locais", "emprestimos", "movimentacoes", "guias", "contadores", "eventos"];
const ehLocal = ["localhost", "127.0.0.1"].includes(location.hostname);

// Só no computador de desenvolvimento: modo de teste a partir do backup local, sem login.
async function copiaDoBackup() {
  const r = await fetch("backup/2026-10-27.json", { cache: "no-store" });
  if (!r.ok) throw new Error("backup local não encontrado");
  const b = await r.json(), copia = {};
  COLECOES.forEach(col => {
    const campos = b.meta?.camposTimestamp?.[col] || [];
    copia[col] = (b.colecoes?.[col] || []).map(d => { const x = { ...d }; campos.forEach(c => { if (x[c]) x[c] = carimbo(x[c]); }); return x; });
  });
  return copia;
}

onAuthStateChanged(auth, async user => {
  if (iniciado) { if (!user && !window.__inv?.semLogin) window.location.replace("index.html"); return; }
  let semLogin = false;
  if (!user) {
    if (!(ehDemo && ehLocal)) return void window.location.replace("index.html" + location.search);
    semLogin = true;
    user = { uid: "teste-local", email: "teste@local" };
  }
  iniciado = true;
  $("user-email").textContent = user.email || "Usuário";
  $("user-email").title = user.email || "";
  $("user-avatar").textContent = iniciais(user.email);
  aplicarTema(document.documentElement.dataset.theme);
  montarNav();
  ligarControles();

  let backend = criarBackendFirestore();
  if (ehDemo) {
    $("demo-banner").classList.remove("hidden");
    let copia = {};
    if (semLogin) copia = await copiaDoBackup();
    else for (const col of COLECOES) { try { copia[col] = await backend.query(col, {}); } catch (e) { copia[col] = []; } }
    backend = criarBackendMemoria(copia);
  }
  iniciarStore(backend, user);
  window.__inv = { state, modo: backend.modo, semLogin };
  let sincronizado = false;
  onChange(chaves => {
    atualizarNav(); atualizarSync(); controle?.atualizar?.(chaves); icones();
    // Uma vez por sessão: todo local e categoria usados nos itens viram cadastro.
    if (!sincronizado && cadastrosCarregados() && state.status.locais === "ok" && state.status.categorias === "ok") {
      sincronizado = true;
      sincronizarCadastros().catch(err => console.warn("Cadastro automático de locais e categorias não concluído:", err?.code || err));
    }
  });
  rotear();
  atualizarSync();
});

export { navegar };
