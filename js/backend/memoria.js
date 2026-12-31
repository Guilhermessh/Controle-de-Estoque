// Adaptador em memória para o modo de teste (?demo): parte de uma cópia dos dados reais
// e nunca grava no Firestore. Imita o comportamento do adaptador real (transações atômicas,
// update falha em documento inexistente, ordenação e limite nas consultas).

class Carimbo {
  constructor(ms) { this.ms = ms; }
  toDate() { return new Date(this.ms); }
  toMillis() { return this.ms; }
}
const AGORA = Object.freeze({ __agora: true });
export const carimbo = valor => new Carimbo(typeof valor === "number" ? valor : Date.parse(valor));

const ehTempo = v => v && typeof v === "object" && typeof v.toMillis === "function";
function copiar(v) {
  if (Array.isArray(v)) return v.map(copiar);
  if (ehTempo(v) || v === null || typeof v !== "object") return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copiar(x)]));
}
function resolver(v, ms) {
  if (v && v.__agora === true) return new Carimbo(ms);
  if (Array.isArray(v)) return v.map(x => resolver(x, ms));
  if (ehTempo(v) || v === null || typeof v !== "object") return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolver(x, ms)]));
}
const valorOrdem = v => ehTempo(v) ? v.toMillis() : v ?? "";
function comparar(a, b) {
  const x = valorOrdem(a), y = valorOrdem(b);
  if (typeof x === "number" && typeof y === "number") return x - y;
  return String(x).localeCompare(String(y), "pt-BR", { numeric: true });
}

export function criarBackendMemoria(inicial = {}) {
  const dados = new Map();
  Object.entries(inicial).forEach(([col, docs]) => dados.set(col, new Map(docs.map(({ id, ...d }) => [id, copiar(d)]))));
  const ouvintes = new Map();
  let fila = Promise.resolve(), seq = 0;

  const tabela = col => { if (!dados.has(col)) dados.set(col, new Map()); return dados.get(col); };
  function listar(col, opts = {}) {
    let docs = [...tabela(col)].map(([id, d]) => ({ id, ...copiar(d) }));
    (opts.where || []).forEach(([campo, op, valor]) => { if (op === "==") docs = docs.filter(d => d[campo] === valor); });
    if (opts.orderBy) {
      const [campo, dir = "asc"] = opts.orderBy, s = dir === "desc" ? -1 : 1;
      docs.sort((a, b) => s * comparar(a[campo], b[campo]));
      if (opts.startAfter !== undefined) docs = docs.filter(d => s * comparar(d[campo], opts.startAfter) > 0);
    }
    return opts.limit ? docs.slice(0, opts.limit) : docs;
  }
  function emitir(col) {
    (ouvintes.get(col) || new Set()).forEach(o => setTimeout(() => o.onData(listar(col, o.opts), { fromCache: false }), 0));
  }

  return {
    modo: "memoria",
    listen(col, opts, onData) {
      const o = { opts, onData };
      if (!ouvintes.has(col)) ouvintes.set(col, new Set());
      ouvintes.get(col).add(o);
      setTimeout(() => onData(listar(col, opts), { fromCache: false }), 0);
      return () => ouvintes.get(col).delete(o);
    },
    async query(col, opts) { return listar(col, opts); },
    async get(col, id) { const d = tabela(col).get(id); return d ? { id, ...copiar(d) } : null; },
    transact(fn) {
      const executar = async () => {
        const escritas = [];
        const tx = {
          async get(col, id) { const d = tabela(col).get(id); return { exists: !!d, id, data: d ? copiar(d) : null }; },
          set(col, id, d) { escritas.push(["set", col, id, copiar(d)]); },
          update(col, id, d) { escritas.push(["update", col, id, copiar(d)]); },
          delete(col, id) { escritas.push(["delete", col, id]); }
        };
        const resultado = await fn(tx);
        const ms = Date.now(), alteradas = new Set();
        for (const [op, col, id] of escritas) {
          if (op === "update" && !tabela(col).has(id)) throw Object.assign(new Error(`Documento ${col}/${id} não existe`), { code: "not-found" });
        }
        for (const [op, col, id, d] of escritas) {
          const t = tabela(col);
          if (op === "set") t.set(id, resolver(d, ms));
          if (op === "update") t.set(id, { ...t.get(id), ...resolver(d, ms) });
          if (op === "delete") t.delete(id);
          alteradas.add(col);
        }
        alteradas.forEach(emitir);
        return resultado;
      };
      const p = fila.then(executar);
      fila = p.catch(() => {});
      return p;
    },
    newId() { return "demo" + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6); },
    now() { return AGORA; }
  };
}
