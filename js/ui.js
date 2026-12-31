// Peças de interface reutilizáveis: ícones, avisos, diálogos, painel lateral e menus.
import { esc } from "./util.js";

let iconesAgendados = false;
export function icones() {
  if (iconesAgendados) return;
  iconesAgendados = true;
  (document.hidden ? fn => setTimeout(fn, 16) : requestAnimationFrame)(() => { iconesAgendados = false; window.lucide?.createIcons(); });
}
export const ic = (nome, extra = "") => `<i data-lucide="${nome}"${extra ? " " + extra : ""}></i>`;

// ── Avisos (toasts) ──────────────────────────────────
function pilha() {
  let el = document.querySelector(".toasts");
  if (!el) { el = document.createElement("div"); el.className = "toasts"; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite"); document.body.appendChild(el); }
  return el;
}
export function toast(msg, tipo = "sucesso", opts = {}) {
  const icone = { sucesso: "circle-check", erro: "circle-alert", aviso: "triangle-alert", info: "info" }[tipo] || "info";
  const t = document.createElement("div");
  t.className = `toast toast-${tipo}`;
  t.innerHTML = `${ic(icone)}<span>${esc(msg)}</span>${opts.acao ? `<button class="acao" type="button">${esc(opts.acao)}</button>` : ""}`;
  pilha().appendChild(t); icones();
  const sair = () => { t.classList.add("saindo"); setTimeout(() => t.remove(), 220); };
  if (opts.acao) t.querySelector(".acao").addEventListener("click", () => { sair(); opts.onAcao?.(); });
  setTimeout(sair, opts.duracao || (tipo === "erro" ? 6000 : 4000));
}
export function erro(err, padrao = "Não foi possível concluir a operação.") {
  console.error(err);
  const msg = err?.code === "permission-denied"
    ? "O Firebase recusou a gravação. As regras de acesso precisam ser atualizadas."
    : err?.userMessage || padrao;
  toast(msg, "erro");
}
export const falha = msg => Object.assign(new Error(msg), { userMessage: msg });

// ── Diálogo e painel lateral ─────────────────────────
export function abrir({ tipo = "modal", classe = "", eyebrow, titulo, sub, corpo = "", rodape = "", onMount, onClose } = {}) {
  const dlg = document.createElement("dialog");
  dlg.className = `${tipo} ${classe}`.trim();
  dlg.innerHTML = `
    <div class="dlg-head">
      <div class="grow">${eyebrow ? `<div class="dlg-eyebrow">${esc(eyebrow)}</div>` : ""}<h2 class="dlg-title">${esc(titulo || "")}</h2>${sub ? `<p class="dlg-sub">${sub}</p>` : ""}</div>
      <button class="btn btn-ghost btn-icon btn-sm" type="button" data-fechar aria-label="Fechar">${ic("x")}</button>
    </div>
    <div class="dlg-body">${corpo}</div>
    ${rodape ? `<div class="dlg-foot">${rodape}</div>` : ""}`;
  document.body.appendChild(dlg);
  let fechado = false;
  const fechar = valor => { if (fechado) return; fechado = true; dlg.close(); dlg.remove(); onClose?.(valor); };
  dlg.addEventListener("cancel", e => { e.preventDefault(); fechar(); });
  dlg.addEventListener("mousedown", e => { if (e.target === dlg) dlg.dataset.fora = "1"; });
  dlg.addEventListener("click", e => {
    if (e.target === dlg && dlg.dataset.fora === "1") fechar();
    delete dlg.dataset.fora;
    if (e.target.closest("[data-fechar]")) fechar();
  });
  dlg.showModal();
  icones();
  const api = { el: dlg, fechar, corpo: dlg.querySelector(".dlg-body"), rodape: dlg.querySelector(".dlg-foot") };
  onMount?.(api);
  return api;
}

export function confirmar({ titulo, mensagem, confirmar = "Confirmar", perigo = false }) {
  return new Promise(resolve => {
    const d = abrir({
      classe: "sm", titulo,
      corpo: `<p class="muted" style="font-size:14px">${mensagem}</p>`,
      rodape: `<button class="btn btn-secondary" type="button" data-fechar>Cancelar</button><button class="btn ${perigo ? "btn-danger" : "btn-primary"}" type="button" data-ok>${esc(confirmar)}</button>`,
      onClose: v => resolve(v === true)
    });
    d.el.querySelector("[data-ok]").addEventListener("click", () => d.fechar(true));
    d.el.querySelector("[data-ok]").focus();
  });
}

// ── Menu de ações ────────────────────────────────────
let menuAtual = null;
export function fecharMenu() { menuAtual?.remove(); menuAtual = null; }
export function menu(ancora, opcoes) {
  fecharMenu();
  const m = document.createElement("div");
  m.className = "menu"; m.setAttribute("role", "menu");
  m.innerHTML = opcoes.map((o, i) => o === "-" ? "<hr>" : `<button type="button" role="menuitem" data-i="${i}" class="${o.perigo ? "perigo" : ""}">${ic(o.icone || "dot")}<span>${esc(o.rotulo)}</span></button>`).join("");
  document.body.appendChild(m); menuAtual = m; icones();
  const r = ancora.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + "px";
  m.style.top = (r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + "px";
  m.addEventListener("click", e => { const b = e.target.closest("[data-i]"); if (!b) return; const o = opcoes[Number(b.dataset.i)]; fecharMenu(); o.acao?.(); });
  m.querySelector("button")?.focus();
}
document.addEventListener("mousedown", e => { if (menuAtual && !menuAtual.contains(e.target)) fecharMenu(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") fecharMenu(); });
window.addEventListener("scroll", fecharMenu, true);
window.addEventListener("resize", fecharMenu);

// ── Formulários ──────────────────────────────────────
export function dadosForm(form) {
  const d = {};
  new FormData(form).forEach((v, k) => { d[k] = typeof v === "string" ? v.trim() : v; });
  return d;
}
export async function ocupado(botao, fn, texto = "Salvando…") {
  const original = botao.innerHTML;
  botao.disabled = true; botao.textContent = texto;
  try { return await fn(); } finally { botao.disabled = false; botao.innerHTML = original; icones(); }
}
export const opcoes = (lista, atual, vazio) =>
  (vazio !== undefined ? `<option value="">${esc(vazio)}</option>` : "") +
  lista.map(v => { const [valor, rotulo] = Array.isArray(v) ? v : [v, v]; return `<option value="${esc(valor)}"${String(valor) === String(atual ?? "") ? " selected" : ""}>${esc(rotulo)}</option>`; }).join("");

export function vazio({ icone = "inbox", titulo, texto = "", acao = "" }) {
  return `<div class="empty"><div class="empty-icon">${ic(icone)}</div><h3>${esc(titulo)}</h3>${texto ? `<p>${texto}</p>` : ""}${acao}</div>`;
}
