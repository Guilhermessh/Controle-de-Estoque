// Adaptador do Firestore: a única parte do sistema que conversa direto com o banco.
import { db } from "../firebase.js";
import {
  collection, doc, onSnapshot, query, orderBy, limit, startAfter, where,
  getDocs, getDoc, runTransaction, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

function montar(col, opts = {}) {
  const partes = [];
  (opts.where || []).forEach(([campo, op, valor]) => partes.push(where(campo, op, valor)));
  if (opts.orderBy) partes.push(orderBy(...opts.orderBy));
  if (opts.startAfter !== undefined) partes.push(startAfter(opts.startAfter));
  if (opts.limit) partes.push(limit(opts.limit));
  return query(collection(db, col), ...partes);
}

export function criarBackendFirestore() {
  return {
    modo: "firestore",
    listen(col, opts, onData, onError) {
      return onSnapshot(montar(col, opts), { includeMetadataChanges: true },
        snap => onData(snap.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) })), { fromCache: snap.metadata.fromCache }),
        onError);
    },
    async get(col, id) {
      const s = await getDoc(doc(db, col, id));
      return s.exists() ? { id: s.id, ...s.data() } : null;
    },
    async query(col, opts) {
      const snap = await getDocs(montar(col, opts));
      return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    },
    transact(fn) {
      return runTransaction(db, t => fn({
        async get(col, id) {
          const s = await t.get(doc(db, col, id));
          return { exists: s.exists(), id, data: s.exists() ? s.data() : null };
        },
        set(col, id, dados) { t.set(doc(db, col, id), dados); },
        update(col, id, dados) { t.update(doc(db, col, id), dados); },
        delete(col, id) { t.delete(doc(db, col, id)); }
      }));
    },
    newId(col) { return doc(collection(db, col)).id; },
    now() { return serverTimestamp(); }
  };
}
