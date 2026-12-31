// Funções pequenas usadas em todo o sistema.

export const esc = valor => String(valor ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c]));
export const numero = valor => Number.isFinite(Number(valor)) ? Number(valor) : 0;
export const norm = valor => String(valor ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
export const limpar = valor => String(valor ?? "").trim().replace(/\s+/g, " ");
export const fmtNum = n => numero(n).toLocaleString("pt-BR");
export const ordenarPt = (a, b) => String(a).localeCompare(String(b), "pt-BR", { numeric: true, sensitivity: "base" });
export const plural = (n, um, varios) => `${fmtNum(n)} ${numero(n) === 1 ? um : varios}`;
export const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// "2026-10-28" → Date local ao meio-dia (evita troca de dia por fuso).
export function dataLocal(valor) {
  if (!valor) return null;
  if (valor.toDate) return valor.toDate();
  if (valor instanceof Date) return valor;
  const [a, m, d] = String(valor).slice(0, 10).split("-").map(Number);
  return a && m && d ? new Date(a, m - 1, d, 12) : null;
}
export const toDate = valor => valor?.toDate ? valor.toDate() : valor instanceof Date ? valor : typeof valor === "string" ? dataLocal(valor) : null;
export const toMillis = valor => toDate(valor)?.getTime() ?? 0;
export function fmtData(valor) { const d = toDate(valor); return d ? d.toLocaleDateString("pt-BR") : "—"; }
export function fmtDataHora(valor) { const d = toDate(valor); return d ? d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "agora"; }
export function fmtHora(valor) { const d = toDate(valor); return d ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "agora"; }
export function isoDia(d = new Date()) { const x = toDate(d) || new Date(); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; }
export function diasAte(valor) {
  const alvo = dataLocal(valor); if (!alvo) return null;
  const hoje = new Date(); hoje.setHours(12, 0, 0, 0);
  return Math.round((alvo - hoje) / 86400000);
}
export function fmtDiaLongo(valor) {
  const d = toDate(valor); if (!d) return "";
  const hoje = isoDia(), ontem = isoDia(new Date(Date.now() - 86400000)), dia = isoDia(d);
  if (dia === hoje) return "Hoje";
  if (dia === ontem) return "Ontem";
  return d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}

export function debounce(fn, ms = 200) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
export function contar(lista, chave) { const m = new Map(); lista.forEach(i => { const k = typeof chave === "function" ? chave(i) : i[chave]; m.set(k, (m.get(k) || 0) + 1); }); return m; }
export const soma = (lista, fn) => lista.reduce((s, i) => s + numero(fn(i)), 0);
export const iniciais = email => (String(email || "U")[0] || "U").toUpperCase();
