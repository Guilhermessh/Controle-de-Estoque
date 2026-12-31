// Estado compartilhado, alimentado pelos listeners em tempo real.
import { MODULOS, TODOS_MODULOS } from "./modulos.js";
import { norm, ordenarPt, toMillis } from "./util.js";

export const PAGINA_MOV = 300;

export const state = {
  backend: null,
  user: null,
  itens: { materiais: [], bebidas: [], patrimonio: [] },
  categorias: [],
  locais: [],
  emprestimos: [],
  eventos: [],
  movRecentes: [],
  movAntigas: [],
  guias: [],
  status: {}, // coleção → "carregando" | "ok" | "negado" | "erro"
  sync: "conectando", // online | offline | erro
  fimHistorico: false
};

const ouvintes = new Set();
let pendente = new Set(), agendado = false;
function avisar(chave) {
  pendente.add(chave);
  if (agendado) return;
  agendado = true;
  (document.hidden ? fn => setTimeout(fn, 16) : requestAnimationFrame)(() => { const chaves = pendente; pendente = new Set(); agendado = false; ouvintes.forEach(fn => fn(chaves)); });
}
export const onChange = fn => (ouvintes.add(fn), () => ouvintes.delete(fn));

function ouvir(col, opts, chave, aplicar) {
  state.status[col] = "carregando";
  state.backend.listen(col, opts, (docs, meta) => {
    aplicar(docs);
    state.status[col] = "ok";
    if (col === "estoque") state.sync = meta.fromCache ? "offline" : "online";
    avisar(chave);
  }, err => {
    console.error(`[${col}]`, err);
    state.status[col] = err?.code === "permission-denied" ? "negado" : "erro";
    if (col === "estoque") state.sync = "erro";
    avisar(chave);
  });
}

export function iniciarStore(backend, user) {
  state.backend = backend;
  state.user = user;
  Object.values(MODULOS).forEach(m => ouvir(m.col, {}, m.id, docs => { state.itens[m.id] = docs; }));
  ouvir("categorias", {}, "categorias", docs => { state.categorias = docs; });
  ouvir("locais", {}, "locais", docs => { state.locais = docs; });
  ouvir("emprestimos", { orderBy: ["criadoEm", "desc"] }, "emprestimos", docs => { state.emprestimos = docs; });
  ouvir("movimentacoes", { orderBy: ["criadoEm", "desc"], limit: PAGINA_MOV }, "movimentacoes", docs => { state.movRecentes = docs; });
  ouvir("guias", { orderBy: ["criadoEm", "desc"], limit: 200 }, "guias", docs => { state.guias = docs; });
  ouvir("eventos", {}, "eventos", docs => { state.eventos = docs.sort((a, b) => String(b.data || "").localeCompare(String(a.data || ""))); });
}

// Pronto quando as coleções que alimentam categorias e locais terminaram de carregar.
export const cadastrosCarregados = () => [...TODOS_MODULOS.map(m => MODULOS[m].col), "categorias", "locais"].every(c => ["ok", "negado", "erro"].includes(state.status[c]));

// Foto em tamanho maior: carregada só quando o painel do item abre.
const cacheFotos = new Map();
export async function obterFoto(modulo, id) {
  const chave = `${modulo}__${id}`;
  if (cacheFotos.has(chave)) return cacheFotos.get(chave);
  const doc = await state.backend.get("fotos", chave).catch(() => null);
  const url = doc?.dataUrl || null;
  cacheFotos.set(chave, url);
  return url;
}
export const esquecerFoto = (modulo, id) => cacheFotos.delete(`${modulo}__${id}`);

// Consultas sobre o estado
export const itens = modulo => state.itens[modulo] || [];
export const item = (modulo, id) => itens(modulo).find(i => i.id === id) || null;
export const disponivel = modulo => state.status[MODULOS[modulo].col] !== "negado";

export function movimentacoes() {
  const vistos = new Set(), lista = [];
  [...state.movRecentes, ...state.movAntigas].forEach(m => { if (!vistos.has(m.id)) { vistos.add(m.id); lista.push(m); } });
  return lista.sort((a, b) => toMillis(b.criadoEm) - toMillis(a.criadoEm));
}

export async function carregarMaisMov() {
  const todas = movimentacoes();
  const ultima = todas[todas.length - 1];
  if (!ultima?.criadoEm) { state.fimHistorico = true; avisar("movimentacoes"); return 0; }
  const docs = await state.backend.query("movimentacoes", { orderBy: ["criadoEm", "desc"], startAfter: ultima.criadoEm, limit: PAGINA_MOV });
  state.movAntigas.push(...docs);
  if (docs.length < PAGINA_MOV) state.fimHistorico = true;
  avisar("movimentacoes");
  return docs.length;
}

// Cada local pertence a um estoque. Os antigos, sem estoque, contam como Materiais
// até o cadastro automático separá-los pelos itens guardados neles.
export const moduloLocal = l => (l.modulo && MODULOS[l.modulo] ? l.modulo : "materiais");

// Locais de um estoque (ou de vários, juntando pelo nome): os cadastrados nele
// mais os que aparecem nos itens dele e ainda não foram cadastrados.
export function locais(modulos = TODOS_MODULOS) {
  const lista = [].concat(modulos), mapa = new Map();
  state.locais.filter(l => lista.includes(moduloLocal(l))).forEach(l => { if (!mapa.has(norm(l.nome))) mapa.set(norm(l.nome), { ...l, modulo: moduloLocal(l), registrado: true }); });
  lista.forEach(m => itens(m).forEach(i => {
    const nome = String(i.localizacao || "").trim();
    if (nome && !mapa.has(norm(nome))) mapa.set(norm(nome), { id: null, nome, modulo: m, registrado: false });
  }));
  return [...mapa.values()].sort((a, b) => (a.ordem ?? 999) - (b.ordem ?? 999) || ordenarPt(a.nome, b.nome));
}

// Categorias do módulo: as cadastradas mais as que só existem nos itens.
export function categorias(modulo) {
  const mapa = new Map();
  state.categorias.filter(c => (c.modulo || "materiais") === modulo).forEach(c => mapa.set(norm(c.nome), { ...c, legado: false }));
  itens(modulo).forEach(i => {
    const nome = String(i.categoria || "").trim();
    if (nome && !mapa.has(norm(nome))) mapa.set(norm(nome), { id: null, nome, cor: "#64748b", modulo, legado: true });
  });
  return [...mapa.values()].sort((a, b) => ordenarPt(a.nome, b.nome));
}
export function corCategoria(modulo, nome) {
  const c = state.categorias.find(x => (x.modulo || "materiais") === modulo && norm(x.nome) === norm(nome));
  return c?.cor || "#94a3b8";
}

export function movsDoItem(itemId) { return movimentacoes().filter(m => m.itemId === itemId); }
export async function historicoDoItem(itemId) {
  const docs = await state.backend.query("movimentacoes", { where: [["itemId", "==", itemId]] });
  return docs.sort((a, b) => toMillis(b.criadoEm) - toMillis(a.criadoEm));
}
