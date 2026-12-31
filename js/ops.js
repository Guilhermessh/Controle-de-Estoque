// Todas as gravações do sistema. Cada operação roda numa transação: lê primeiro,
// valida, e só então grava o item e o registro de histórico juntos.
import { state, item, itens, movimentacoes, moduloLocal } from "./store.js";
import { MODULOS, TODOS_MODULOS, CATEGORIAS_PADRAO, idTombamento, tipoMov, moduloMov, TIPOS_MOV } from "./modulos.js";
import { numero, norm, limpar, novoId, fmtData, ordenarPt } from "./util.js";
import { falha } from "./ui.js";

const B = () => state.backend;
const usuario = () => ({ usuarioId: state.user?.uid || "", usuarioEmail: state.user?.email || "Usuário" });

// O Firestore recusa campos "undefined": remove-os (mantendo marcadores de data do servidor).
function limpo(o) {
  if (Array.isArray(o)) return o.map(limpo);
  if (o && typeof o === "object" && Object.getPrototypeOf(o) === Object.prototype && !o.__agora) {
    return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, limpo(v)]));
  }
  return o;
}
const registro = dados => limpo({ ...dados, ...usuario(), criadoEm: B().now() });
const vazioParaNulo = v => (v === "" || v === undefined ? null : v);

// Mesmo item em outro local: nome, categoria e unidade iguais (e marca/apresentação nos perecíveis).
function chaveItem(modulo, i) {
  const extra = MODULOS[modulo].perecivel ? `|${norm(i.marca)}|${norm(i.apresentacao)}` : "";
  return `${norm(i.nome)}|${norm(i.categoria)}|${norm(i.unidade)}${extra}`;
}

// Lotes (bebidas e alimentos)
const totalLotes = it => (it.lotes || []).reduce((s, l) => s + numero(l.quantidade), 0);
function ordenarLotes(lotes) { return [...lotes].sort((a, b) => (a.validade || "9999").localeCompare(b.validade || "9999")); }
function porNoLote(it, validade, n) {
  it.lotes = it.lotes || [];
  const v = validade || null;
  let lote = it.lotes.find(l => (l.validade || null) === v);
  if (!lote) { lote = { id: novoId(), validade: v, quantidade: 0 }; it.lotes.push(lote); }
  lote.quantidade = numero(lote.quantidade) + n;
  it.lotes = ordenarLotes(it.lotes);
  return lote;
}
// Tira n unidades: do lote escolhido ou do que vence antes (FEFO). Devolve as partes retiradas.
function tirarDosLotes(it, n, loteId) {
  const partes = [];
  let resta = n;
  const fila = loteId ? (it.lotes || []).filter(l => l.id === loteId) : ordenarLotes(it.lotes || []);
  for (const lote of fila) {
    if (resta <= 0) break;
    const tira = Math.min(resta, numero(lote.quantidade));
    if (tira <= 0) continue;
    lote.quantidade = numero(lote.quantidade) - tira;
    partes.push({ loteId: lote.id, validade: lote.validade || null, quantidade: tira });
    resta -= tira;
  }
  if (resta > 0) throw falha(`Saldo insuficiente de "${it.nome}"${loteId ? " nesse lote" : ""}. Disponível: ${n - resta}.`);
  it.lotes = it.lotes.filter(l => numero(l.quantidade) > 0);
  return partes;
}
const rotuloLote = v => (v ? `Validade ${fmtData(v)}` : "Sem validade");

async function proximaGuia(tx) {
  const s = await tx.get("contadores", "guias");
  const ano = new Date().getFullYear();
  const seq = s.exists && numero(s.data.ano) === ano ? numero(s.data.seq) + 1 : 1;
  return { ano, seq, numero: `${ano}-${String(seq).padStart(4, "0")}` };
}

// Cadastro e edição de itens de estoque
export async function salvarItem(modulo, id, form) {
  const m = MODULOS[modulo];
  const dados = {
    nome: limpar(form.nome), categoria: limpar(form.categoria), unidade: limpar(form.unidade) || "un",
    minimo: Math.max(0, numero(form.minimo)), localizacao: limpar(form.localizacao), observacao: limpar(form.observacao)
  };
  if (m.perecivel) { dados.marca = limpar(form.marca); dados.apresentacao = limpar(form.apresentacao); }
  if (!dados.nome) throw falha("Informe o nome do item.");
  if (!dados.localizacao) throw falha("Escolha o local.");
  const repetido = itens(modulo).find(i => i.id !== id && chaveItem(modulo, i) === chaveItem(modulo, dados) && norm(i.localizacao) === norm(dados.localizacao));
  if (repetido) throw falha(`"${repetido.nome}" já está cadastrado em ${repetido.localizacao}. Registre uma entrada nele em vez de criar outro.`);

  return B().transact(async tx => {
    if (!id) {
      const novo = B().newId(m.col);
      if (m.perecivel) {
        dados.lotes = [];
        (form.lotes || []).forEach(l => { if (numero(l.quantidade) > 0) porNoLote(dados, vazioParaNulo(l.validade), numero(l.quantidade)); });
        dados.quantidade = totalLotes(dados);
      } else dados.quantidade = Math.max(0, numero(form.quantidade));
      tx.set(m.col, novo, limpo({ ...dados, criadoEm: B().now(), atualizadoEm: B().now() }));
      tx.set("movimentacoes", B().newId("movimentacoes"), registro({
        modulo, tipo: "cadastro", motivo: "Cadastro inicial", itemId: novo, itemNome: dados.nome, unidade: dados.unidade,
        quantidade: dados.quantidade, variacao: dados.quantidade, saldo: dados.quantidade, origem: dados.localizacao
      }));
      return novo;
    }
    const s = await tx.get(m.col, id);
    if (!s.exists) throw falha("Esse item foi excluído por outra pessoa.");
    const antes = s.data;
    if (!m.perecivel && form.quantidade !== undefined) dados.quantidade = Math.max(0, numero(form.quantidade));
    tx.update(m.col, id, limpo({ ...dados, atualizadoEm: B().now() }));
    const base = { modulo, itemId: id, itemNome: dados.nome, unidade: dados.unidade };
    if (!m.perecivel && dados.quantidade !== undefined && dados.quantidade !== numero(antes.quantidade)) {
      tx.set("movimentacoes", B().newId("movimentacoes"), registro({ ...base, tipo: "ajuste", motivo: "Edição do cadastro",
        quantidade: Math.abs(dados.quantidade - numero(antes.quantidade)), variacao: dados.quantidade - numero(antes.quantidade), saldo: dados.quantidade, origem: dados.localizacao }));
    }
    if (norm(antes.localizacao) !== norm(dados.localizacao)) {
      const q = numero(dados.quantidade ?? antes.quantidade);
      tx.set("movimentacoes", B().newId("movimentacoes"), registro({ ...base, tipo: "transferencia", motivo: "Mudança de local no cadastro",
        quantidade: q, variacao: 0, saldo: q, origem: antes.localizacao || "", destino: dados.localizacao }));
    }
    return id;
  });
}

export async function excluirItem(modulo, id) {
  const m = MODULOS[modulo];
  if (state.emprestimos.some(e => e.itemId === id && e.status !== "devolvido")) throw falha("Esse item tem empréstimo ativo. Registre a devolução antes de excluir.");
  return B().transact(async tx => {
    const s = await tx.get(m.col, id);
    if (!s.exists) return;
    const it = s.data, q = m.unico ? 1 : numero(it.quantidade);
    tx.delete(m.col, id);
    tx.set("movimentacoes", B().newId("movimentacoes"), registro({ modulo, tipo: "exclusao", motivo: "Cadastro excluído",
      itemId: id, itemNome: it.nome || it.descricao, unidade: it.unidade || "un", quantidade: q, variacao: -q, saldo: 0, origem: it.localizacao || "", tombamento: it.tombamento }));
  });
}

export async function ajusteRapido(modulo, id, delta) {
  const m = MODULOS[modulo];
  return B().transact(async tx => {
    const s = await tx.get(m.col, id);
    if (!s.exists) throw falha("Esse item foi excluído.");
    const it = s.data, atual = numero(it.quantidade), saldo = Math.max(0, atual + delta);
    if (saldo === atual) return;
    tx.update(m.col, id, { quantidade: saldo, atualizadoEm: B().now() });
    tx.set("movimentacoes", B().newId("movimentacoes"), registro({ modulo, tipo: delta > 0 ? "entrada" : "saida",
      motivo: delta > 0 ? "Entrada rápida" : "Saída rápida", itemId: id, itemNome: it.nome, unidade: it.unidade || "un",
      quantidade: Math.abs(saldo - atual), variacao: saldo - atual, saldo, origem: it.localizacao || "" }));
  });
}

export async function corrigirValidade(modulo, id, loteId, validade) {
  const m = MODULOS[modulo];
  return B().transact(async tx => {
    const s = await tx.get(m.col, id);
    if (!s.exists) throw falha("Esse item foi excluído.");
    const it = s.data, lote = (it.lotes || []).find(l => l.id === loteId);
    if (!lote) throw falha("Esse lote não existe mais.");
    const v = vazioParaNulo(validade), outro = it.lotes.find(l => l.id !== loteId && (l.validade || null) === v);
    if (outro) { outro.quantidade = numero(outro.quantidade) + numero(lote.quantidade); it.lotes = it.lotes.filter(l => l.id !== loteId); }
    else lote.validade = v;
    tx.update(m.col, id, { lotes: ordenarLotes(it.lotes), atualizadoEm: B().now() });
  });
}

// Movimentação com vários itens (gera guia)
// op = { tipo, linhas: [{ modulo, itemId, quantidade, loteId, validade, contagem }], destino, motivo, evento, documento, responsavel, observacao }
export async function registrarMovimentacao(op) {
  const { tipo } = op;
  const destino = limpar(op.destino);
  const detalhes = { motivo: limpar(op.motivo), evento: limpar(op.evento), documento: limpar(op.documento), responsavel: limpar(op.responsavel), observacao: limpar(op.observacao) };
  const linhas = (op.linhas || []).filter(l => l.itemId);
  if (!linhas.length) throw falha("Adicione pelo menos um item.");
  if (!detalhes.motivo) throw falha("Escolha o motivo.");
  if (tipo === "transferencia" && !destino) throw falha("Escolha o local de destino.");

  // Destino de cada transferência, procurado no estado local e confirmado dentro da transação.
  const destinos = {};
  if (tipo === "transferencia") linhas.forEach(l => {
    const origem = item(l.modulo, l.itemId);
    if (!origem) throw falha("Um dos itens não existe mais. Atualize a lista.");
    if (norm(origem.localizacao) === norm(destino)) throw falha(`"${origem.nome}" já está em ${destino}.`);
    const alvo = itens(l.modulo).find(i => i.id !== origem.id && norm(i.localizacao) === norm(destino) && chaveItem(l.modulo, i) === chaveItem(l.modulo, origem));
    destinos[`${l.modulo}/${l.itemId}`] = alvo?.id || null;
  });

  if (op.eventoId && tipo !== "saida") throw falha("Só saídas podem ser ligadas a um evento.");

  return B().transact(async tx => {
    const guia = await proximaGuia(tx);
    let evento = null;
    if (op.eventoId) {
      const s = await tx.get("eventos", op.eventoId);
      if (!s.exists) throw falha("Esse evento foi excluído.");
      evento = { id: op.eventoId, ...s.data };
      if (!["planejado", "em_andamento"].includes(evento.status)) throw falha(`O evento "${evento.nome}" já foi ${evento.status === "concluido" ? "concluído" : "cancelado"}.`);
      detalhes.evento = evento.nome;
    }
    const docs = {}, alvos = {}, alvosPorId = {}, saidas = [];
    for (const l of linhas) {
      const k = `${l.modulo}/${l.itemId}`;
      if (docs[k]) continue;
      const s = await tx.get(MODULOS[l.modulo].col, l.itemId);
      if (!s.exists) throw falha("Um dos itens foi excluído enquanto você preenchia. Atualize a lista e tente de novo.");
      docs[k] = { id: l.itemId, ...s.data };
      const did = destinos[k];
      if (did) {
        const chaveId = `${l.modulo}/${did}`;
        if (!alvosPorId[chaveId]) { const d = await tx.get(MODULOS[l.modulo].col, did); if (d.exists) alvosPorId[chaveId] = { id: did, ...d.data, _mod: l.modulo }; }
        if (alvosPorId[chaveId]) alvos[k] = alvosPorId[chaveId];
      }
    }

    const guiaId = B().newId("guias");
    const comum = { tipo, ...detalhes, guiaId, guiaNumero: guia.numero, eventoId: evento?.id };
    const movs = [], linhasGuia = [];

    for (const l of linhas) {
      const k = `${l.modulo}/${l.itemId}`, m = MODULOS[l.modulo], it = docs[k], n = numero(l.quantidade);
      const base = { ...comum, modulo: l.modulo, itemId: it.id, itemNome: it.nome, unidade: it.unidade || "un", origem: it.localizacao || "" };
      if (tipo !== "ajuste" && n <= 0) throw falha(`Informe a quantidade de "${it.nome}".`);

      if (tipo === "entrada") {
        let lote = null;
        if (m.perecivel) { lote = porNoLote(it, vazioParaNulo(l.validade), n); it.quantidade = totalLotes(it); }
        else it.quantidade = numero(it.quantidade) + n;
        movs.push({ ...base, quantidade: n, variacao: n, saldo: it.quantidade, loteId: lote?.id, loteValidade: lote ? lote.validade : undefined });
        linhasGuia.push({ modulo: l.modulo, itemId: it.id, itemNome: it.nome, unidade: base.unidade, quantidade: n, lote: m.perecivel ? rotuloLote(lote.validade) : "", origem: base.origem });
      }

      if (tipo === "saida") {
        if (m.perecivel) {
          const partes = tirarDosLotes(it, n, l.loteId); it.quantidade = totalLotes(it);
          partes.forEach(p => movs.push({ ...base, quantidade: p.quantidade, variacao: -p.quantidade, saldo: it.quantidade, loteId: p.loteId, loteValidade: p.validade }));
          linhasGuia.push({ modulo: l.modulo, itemId: it.id, itemNome: it.nome, unidade: base.unidade, quantidade: n, lote: partes.map(p => rotuloLote(p.validade)).join(" · "), origem: base.origem });
          saidas.push({ modulo: l.modulo, itemId: it.id, itemNome: it.nome, unidade: base.unidade, origem: base.origem, quantidade: n, partes });
        } else {
          if (numero(it.quantidade) < n) throw falha(`Saldo insuficiente de "${it.nome}". Disponível: ${numero(it.quantidade)} ${it.unidade || "un"}.`);
          it.quantidade = numero(it.quantidade) - n;
          movs.push({ ...base, quantidade: n, variacao: -n, saldo: it.quantidade });
          linhasGuia.push({ modulo: l.modulo, itemId: it.id, itemNome: it.nome, unidade: base.unidade, quantidade: n, lote: "", origem: base.origem });
          saidas.push({ modulo: l.modulo, itemId: it.id, itemNome: it.nome, unidade: base.unidade, origem: base.origem, quantidade: n, partes: [] });
        }
      }

      if (tipo === "ajuste") {
        const contagem = Math.max(0, numero(l.contagem));
        if (m.perecivel) {
          let lote = (it.lotes || []).find(x => x.id === l.loteId);
          if (!lote) lote = porNoLote(it, vazioParaNulo(l.validade), 0);
          const delta = contagem - numero(lote.quantidade);
          if (delta === 0) continue;
          lote.quantidade = contagem; it.lotes = it.lotes.filter(x => numero(x.quantidade) > 0); it.quantidade = totalLotes(it);
          movs.push({ ...base, quantidade: Math.abs(delta), variacao: delta, saldo: it.quantidade, loteId: lote.id, loteValidade: lote.validade || null });
          linhasGuia.push({ modulo: l.modulo, itemId: it.id, itemNome: it.nome, unidade: base.unidade, quantidade: delta, lote: rotuloLote(lote.validade), origem: base.origem, contagem });
        } else {
          const delta = contagem - numero(it.quantidade);
          if (delta === 0) continue;
          it.quantidade = contagem;
          movs.push({ ...base, quantidade: Math.abs(delta), variacao: delta, saldo: contagem });
          linhasGuia.push({ modulo: l.modulo, itemId: it.id, itemNome: it.nome, unidade: base.unidade, quantidade: delta, lote: "", origem: base.origem, contagem });
        }
      }

      if (tipo === "transferencia") {
        let alvo = alvos[k];
        if (!alvo) {
          alvo = Object.values(alvosPorId).find(a => a.novo && a._mod === l.modulo && chaveItem(l.modulo, a) === chaveItem(l.modulo, it));
          if (!alvo) {
            const novoIdItem = B().newId(m.col);
            alvo = { id: novoIdItem, nome: it.nome, categoria: it.categoria || "", unidade: it.unidade || "un", minimo: 0, localizacao: destino, observacao: "", quantidade: 0, novo: true, _mod: l.modulo };
            if (m.perecivel) { alvo.marca = it.marca || ""; alvo.apresentacao = it.apresentacao || ""; alvo.lotes = []; }
            alvosPorId[`${l.modulo}/${novoIdItem}`] = alvo;
          }
          alvos[k] = alvo;
        }
        let rotulo = "";
        if (m.perecivel) {
          const partes = tirarDosLotes(it, n, l.loteId);
          partes.forEach(p => porNoLote(alvo, p.validade, p.quantidade));
          it.quantidade = totalLotes(it); alvo.quantidade = totalLotes(alvo);
          rotulo = partes.map(p => rotuloLote(p.validade)).join(" · ");
        } else {
          if (numero(it.quantidade) < n) throw falha(`Saldo insuficiente de "${it.nome}" em ${it.localizacao}. Disponível: ${numero(it.quantidade)}.`);
          it.quantidade = numero(it.quantidade) - n; alvo.quantidade = numero(alvo.quantidade) + n;
        }
        movs.push({ ...base, quantidade: n, variacao: -n, saldo: it.quantidade, destino });
        movs.push({ ...base, itemId: alvo.id, quantidade: n, variacao: n, saldo: alvo.quantidade, destino });
        linhasGuia.push({ modulo: l.modulo, itemId: it.id, itemNome: it.nome, unidade: base.unidade, quantidade: n, lote: rotulo, origem: base.origem, destino });
      }
    }
    if (!movs.length && !op.inventario) throw falha("Nenhuma diferença entre a contagem e o saldo atual.");

    // Itens que saíram para o evento: somados por item, guardando de quais lotes vieram.
    if (evento) {
      const lista = (evento.itens || []).map(x => ({ ...x, lotes: [...(x.lotes || [])] }));
      saidas.forEach(sd => {
        let x = lista.find(y => y.modulo === sd.modulo && y.itemId === sd.itemId);
        if (!x) { x = { modulo: sd.modulo, itemId: sd.itemId, itemNome: sd.itemNome, unidade: sd.unidade, origem: sd.origem, saiu: 0, lotes: [] }; lista.push(x); }
        x.saiu = numero(x.saiu) + sd.quantidade;
        sd.partes.forEach(p => { const lt = x.lotes.find(z => (z.validade || null) === (p.validade || null)); if (lt) lt.quantidade = numero(lt.quantidade) + p.quantidade; else x.lotes.push({ validade: p.validade || null, quantidade: p.quantidade }); });
      });
      tx.update("eventos", evento.id, limpo({ itens: lista, status: "em_andamento", guias: [...(evento.guias || []), guia.numero], atualizadoEm: B().now() }));
    }

    // Gravações
    tx.set("contadores", "guias", { ano: guia.ano, seq: guia.seq });
    Object.entries(docs).forEach(([k, it]) => {
      const m = MODULOS[k.split("/")[0]];
      tx.update(m.col, it.id, limpo(m.perecivel ? { lotes: it.lotes || [], quantidade: it.quantidade, atualizadoEm: B().now() } : { quantidade: it.quantidade, atualizadoEm: B().now() }));
    });
    Object.values(alvosPorId).forEach(a => {
      const m = MODULOS[a._mod];
      const campos = m.perecivel ? { lotes: a.lotes || [], quantidade: a.quantidade } : { quantidade: a.quantidade };
      if (a.novo) { const { id, novo, _mod, ...resto } = a; tx.set(m.col, id, limpo({ ...resto, ...campos, criadoEm: B().now(), atualizadoEm: B().now() })); }
      else tx.update(m.col, a.id, limpo({ ...campos, atualizadoEm: B().now() }));
    });
    movs.forEach(mv => tx.set("movimentacoes", B().newId("movimentacoes"), registro(mv)));
    const dadosGuia = limpo({ numero: guia.numero, ano: guia.ano, seq: guia.seq, tipo, ...detalhes, destino: destino || undefined, linhas: linhasGuia, totalItens: linhasGuia.length,
      eventoId: evento?.id, inventario: op.inventario ? { ...op.inventario, diferencas: linhasGuia.length } : undefined });
    tx.set("guias", guiaId, registro(dadosGuia));
    return { guiaId, ...dadosGuia, usuarioEmail: state.user?.email, criadoEm: new Date() };
  });
}

// Estorno de um lançamento
export function podeEstornar(m) {
  const t = tipoMov(m);
  if (!["entrada", "saida", "ajuste"].includes(t) || !m.itemId || !numero(m.variacao)) return false;
  if (moduloMov(m) === "patrimonio") return false;
  return !movimentacoes().some(x => x.estornoDe === m.id);
}
export async function estornar(mov) {
  if (!podeEstornar(mov)) throw falha("Esse lançamento não pode ser estornado.");
  const modulo = moduloMov(mov), m = MODULOS[modulo], v = -numero(mov.variacao);
  return B().transact(async tx => {
    const s = await tx.get(m.col, mov.itemId);
    if (!s.exists) throw falha("O item desse lançamento foi excluído.");
    const it = { id: mov.itemId, ...s.data };
    if (m.perecivel) {
      if (v > 0) porNoLote(it, mov.loteValidade ?? null, v);
      else tirarDosLotes(it, -v, (it.lotes || []).some(l => l.id === mov.loteId) ? mov.loteId : undefined);
      it.quantidade = totalLotes(it);
      tx.update(m.col, it.id, { lotes: it.lotes, quantidade: it.quantidade, atualizadoEm: B().now() });
    } else {
      if (numero(it.quantidade) + v < 0) throw falha(`Saldo insuficiente de "${it.nome}" para estornar.`);
      it.quantidade = numero(it.quantidade) + v;
      tx.update(m.col, it.id, { quantidade: it.quantidade, atualizadoEm: B().now() });
    }
    tx.set("movimentacoes", B().newId("movimentacoes"), registro({ modulo, tipo: "estorno",
      motivo: `Estorno: ${TIPOS_MOV[tipoMov(mov)].rotulo.toLowerCase()} de ${fmtData(mov.criadoEm)}`, estornoDe: mov.id,
      itemId: it.id, itemNome: it.nome, unidade: it.unidade || "un", quantidade: Math.abs(v), variacao: v, saldo: it.quantidade,
      origem: it.localizacao || "", loteId: mov.loteId, loteValidade: mov.loteValidade }));
  });
}

// Patrimônio
function dadosBem(form) {
  return {
    descricao: limpar(form.descricao), categoria: limpar(form.categoria), marca: limpar(form.marca), modelo: limpar(form.modelo),
    numeroSerie: limpar(form.numeroSerie), localizacao: limpar(form.localizacao), responsavel: limpar(form.responsavel),
    estado: form.estado || "Bom", situacao: form.situacao || "Em uso", dataAquisicao: vazioParaNulo(form.dataAquisicao),
    valor: form.valor === "" || form.valor === undefined ? null : numero(String(form.valor).replace(",", ".")), observacao: limpar(form.observacao)
  };
}
const baseBem = (id, b) => ({ modulo: "patrimonio", itemId: id, itemNome: b.descricao, tombamento: b.tombamento, unidade: "un" });

export async function criarBem(form, origemMaterial) {
  const tombamento = limpar(form.tombamento), id = idTombamento(tombamento);
  if (!tombamento) throw falha("Informe o número de tombamento.");
  const b = { tombamento, ...dadosBem(form) };
  if (!b.descricao) throw falha("Informe a descrição do bem.");
  if (!b.localizacao) throw falha("Escolha o local.");
  return B().transact(async tx => {
    const existe = await tx.get("patrimonio", id);
    if (existe.exists) throw falha(`O tombamento ${tombamento} já está cadastrado (${existe.data.descricao}).`);
    let material = null;
    if (origemMaterial) {
      const s = await tx.get("estoque", origemMaterial);
      if (!s.exists) throw falha("O material de origem foi excluído.");
      material = { id: origemMaterial, ...s.data };
      if (numero(material.quantidade) < 1) throw falha(`"${material.nome}" está com saldo zero.`);
    }
    tx.set("patrimonio", id, limpo({ ...b, criadoEm: B().now(), atualizadoEm: B().now() }));
    tx.set("movimentacoes", B().newId("movimentacoes"), registro({ ...baseBem(id, b), tipo: "cadastro",
      motivo: material ? `Vindo de Materiais (${material.nome})` : "Cadastro do bem", quantidade: 1, variacao: 1, saldo: 1, origem: b.localizacao }));
    if (material) {
      const saldo = numero(material.quantidade) - 1;
      tx.update("estoque", material.id, { quantidade: saldo, atualizadoEm: B().now() });
      tx.set("movimentacoes", B().newId("movimentacoes"), registro({ modulo: "materiais", tipo: "saida", motivo: `Transferido para Patrimônio (tomb. ${tombamento})`,
        itemId: material.id, itemNome: material.nome, unidade: material.unidade || "un", quantidade: 1, variacao: -1, saldo, origem: material.localizacao || "" }));
    }
    return id;
  });
}

export async function editarBem(id, form) {
  const novo = dadosBem(form);
  if (!novo.descricao) throw falha("Informe a descrição do bem.");
  return B().transact(async tx => {
    const s = await tx.get("patrimonio", id);
    if (!s.exists) throw falha("Esse bem foi excluído.");
    const antes = s.data, b = { ...antes, ...novo };
    tx.update("patrimonio", id, limpo({ ...novo, atualizadoEm: B().now() }));
    if (norm(antes.localizacao) !== norm(novo.localizacao) || norm(antes.responsavel) !== norm(novo.responsavel)) {
      tx.set("movimentacoes", B().newId("movimentacoes"), registro({ ...baseBem(id, b), tipo: "transferencia", motivo: "Atualização no cadastro",
        quantidade: 1, variacao: 0, saldo: 1, origem: antes.localizacao || "", destino: novo.localizacao, responsavel: novo.responsavel }));
    }
  });
}

// acao: transferencia | manutencao | retorno | baixa
export async function movimentarBem(id, acao, form) {
  return B().transact(async tx => {
    const s = await tx.get("patrimonio", id);
    if (!s.exists) throw falha("Esse bem foi excluído.");
    const b = s.data;
    if (b.situacao === "Baixado") throw falha("Esse bem já foi baixado.");
    if (b.situacao === "Emprestado" && acao !== "transferencia") throw falha("Esse bem está emprestado. Registre a devolução primeiro.");
    const guia = acao === "transferencia" ? await proximaGuia(tx) : null;
    const comum = { ...baseBem(id, b), quantidade: 1, documento: limpar(form.documento), observacao: limpar(form.observacao), motivo: limpar(form.motivo) };
    let patch, mov;
    if (acao === "transferencia") {
      const destino = limpar(form.destino) || b.localizacao, responsavel = limpar(form.responsavel) || b.responsavel || "";
      if (norm(destino) === norm(b.localizacao) && norm(responsavel) === norm(b.responsavel)) throw falha("Escolha outro local ou outro responsável.");
      patch = { localizacao: destino, responsavel };
      mov = { ...comum, tipo: "transferencia", motivo: comum.motivo || "Transferência de bem", variacao: 0, saldo: 1, origem: b.localizacao || "", destino, responsavel };
    }
    if (acao === "manutencao") { patch = { situacao: "Em manutenção", situacaoAnterior: b.situacao }; mov = { ...comum, tipo: "manutencao", motivo: comum.motivo || "Enviado para manutenção", variacao: 0, saldo: 1, origem: b.localizacao || "", destino: limpar(form.destino) }; }
    if (acao === "retorno") {
      if (b.situacao !== "Em manutenção") throw falha("Esse bem não está em manutenção.");
      patch = { situacao: b.situacaoAnterior && b.situacaoAnterior !== "Em manutenção" ? b.situacaoAnterior : "Em uso", estado: form.estado || b.estado };
      mov = { ...comum, tipo: "manutencao", motivo: comum.motivo || "Retorno da manutenção", variacao: 0, saldo: 1, origem: b.localizacao || "" };
    }
    if (acao === "baixa") { patch = { situacao: "Baixado", dataBaixa: B().now() }; mov = { ...comum, tipo: "baixa", motivo: comum.motivo || "Baixa patrimonial", variacao: -1, saldo: 0, origem: b.localizacao || "" }; }
    tx.update("patrimonio", id, limpo({ ...patch, atualizadoEm: B().now() }));
    let guiaId = null;
    if (guia) {
      guiaId = B().newId("guias");
      mov.guiaId = guiaId; mov.guiaNumero = guia.numero;
      tx.set("contadores", "guias", { ano: guia.ano, seq: guia.seq });
      tx.set("guias", guiaId, registro({ numero: guia.numero, ano: guia.ano, seq: guia.seq, tipo: "transferencia", modulo: "patrimonio", motivo: mov.motivo,
        documento: mov.documento, responsavel: mov.responsavel, observacao: mov.observacao, destino: mov.destino, totalItens: 1,
        linhas: [{ modulo: "patrimonio", itemId: id, itemNome: b.descricao, tombamento: b.tombamento, unidade: "un", quantidade: 1, origem: b.localizacao || "", destino: mov.destino }] }));
    }
    tx.set("movimentacoes", B().newId("movimentacoes"), registro(mov));
    return guia ? { guiaId, numero: guia.numero, tipo: "transferencia", modulo: "patrimonio", motivo: mov.motivo, documento: mov.documento, responsavel: mov.responsavel, observacao: mov.observacao, destino: mov.destino,
      linhas: [{ modulo: "patrimonio", itemNome: b.descricao, tombamento: b.tombamento, unidade: "un", quantidade: 1, origem: b.localizacao || "", destino: mov.destino }], usuarioEmail: state.user?.email, criadoEm: new Date() } : null;
  });
}

// Empréstimos
export async function criarEmprestimo(form) {
  const modulo = form.modulo === "patrimonio" ? "patrimonio" : "materiais", m = MODULOS[modulo];
  const qtd = modulo === "patrimonio" ? 1 : numero(form.quantidade);
  const dados = { responsavel: limpar(form.responsavel), setor: limpar(form.setor), contato: limpar(form.contato), finalidade: limpar(form.finalidade), previsaoDevolucao: form.previsaoDevolucao };
  if (!form.itemId) throw falha("Escolha o item.");
  if (qtd < 1) throw falha("Informe a quantidade.");
  if (!dados.responsavel || !dados.setor) throw falha("Informe o responsável e o setor.");
  return B().transact(async tx => {
    const s = await tx.get(m.col, form.itemId);
    if (!s.exists) throw falha("Esse item foi excluído.");
    const it = s.data, nome = it.nome || it.descricao;
    let saldo = 1, extra = {};
    if (modulo === "patrimonio") {
      if (["Emprestado", "Em manutenção", "Baixado"].includes(it.situacao)) throw falha(`Esse bem está "${it.situacao}".`);
      tx.update(m.col, form.itemId, { situacao: "Emprestado", situacaoAnterior: it.situacao || "Em uso", atualizadoEm: B().now() });
      extra = { tombamento: it.tombamento };
    } else {
      saldo = numero(it.quantidade) - qtd;
      if (saldo < 0) throw falha(`Só há ${numero(it.quantidade)} ${it.unidade || "un"} de "${nome}".`);
      tx.update(m.col, form.itemId, { quantidade: saldo, atualizadoEm: B().now() });
    }
    const id = B().newId("emprestimos");
    tx.set("emprestimos", id, limpo({ modulo, itemId: form.itemId, itemNome: nome, unidade: it.unidade || "un", quantidade: qtd, ...dados, ...extra,
      status: "ativo", criadoPor: state.user?.uid || "", criadoPorEmail: state.user?.email || "Usuário", criadoEm: B().now() }));
    tx.set("movimentacoes", B().newId("movimentacoes"), registro({ modulo, tipo: "emprestimo", motivo: `Empréstimo para ${dados.responsavel}`, ...extra,
      itemId: form.itemId, itemNome: nome, unidade: it.unidade || "un", quantidade: qtd, variacao: modulo === "patrimonio" ? 0 : -qtd, saldo, origem: it.localizacao || "", responsavel: dados.responsavel, evento: dados.finalidade }));
  });
}

export async function devolverEmprestimo(id) {
  return B().transact(async tx => {
    const ls = await tx.get("emprestimos", id);
    if (!ls.exists || ls.data.status === "devolvido") throw falha("Esse empréstimo já foi encerrado.");
    const e = ls.data, modulo = e.modulo === "patrimonio" ? "patrimonio" : "materiais", m = MODULOS[modulo];
    const s = await tx.get(m.col, e.itemId);
    if (!s.exists) throw falha("O item original foi excluído; não dá para devolver ao estoque.");
    const it = s.data;
    let saldo = 1;
    if (modulo === "patrimonio") tx.update(m.col, e.itemId, { situacao: it.situacaoAnterior && it.situacaoAnterior !== "Emprestado" ? it.situacaoAnterior : "Em uso", atualizadoEm: B().now() });
    else { saldo = numero(it.quantidade) + numero(e.quantidade); tx.update(m.col, e.itemId, { quantidade: saldo, atualizadoEm: B().now() }); }
    tx.update("emprestimos", id, { status: "devolvido", devolvidoEm: B().now(), devolvidoPor: state.user?.uid || "", devolvidoPorEmail: state.user?.email || "Usuário" });
    tx.set("movimentacoes", B().newId("movimentacoes"), registro({ modulo, tipo: "devolucao", motivo: `Devolução de ${e.responsavel}`, tombamento: e.tombamento,
      itemId: e.itemId, itemNome: e.itemNome, unidade: e.unidade || "un", quantidade: numero(e.quantidade), variacao: modulo === "patrimonio" ? 0 : numero(e.quantidade), saldo, origem: it.localizacao || "" }));
  });
}

// Categorias
export async function salvarCategoria(modulo, id, form) {
  const nome = limpar(form.nome);
  if (!nome) throw falha("Informe o nome da categoria.");
  const repetida = state.categorias.find(c => c.id !== id && (c.modulo || "materiais") === modulo && norm(c.nome) === norm(nome));
  if (repetida) throw falha(`A categoria "${repetida.nome}" já existe.`);
  const dados = { nome, descricao: limpar(form.descricao), cor: form.cor || "#64748b", modulo };
  return B().transact(async tx => {
    if (!id) { tx.set("categorias", B().newId("categorias"), limpo({ ...dados, criadoPor: state.user?.uid || "", criadoEm: B().now() })); return; }
    const s = await tx.get("categorias", id);
    if (!s.exists) throw falha("Essa categoria foi excluída.");
    tx.update("categorias", id, dados);
    if (norm(s.data.nome) !== norm(nome) || s.data.nome !== nome) {
      itens(modulo).filter(i => norm(i.categoria) === norm(s.data.nome)).forEach(i => tx.update(MODULOS[modulo].col, i.id, { categoria: nome, atualizadoEm: B().now() }));
    }
  });
}
export async function excluirCategoria(id) {
  const c = state.categorias.find(x => x.id === id);
  if (!c) return;
  if (itens(c.modulo || "materiais").some(i => norm(i.categoria) === norm(c.nome))) throw falha("Essa categoria está em uso. Mude os itens de categoria antes de excluir.");
  return B().transact(async tx => { tx.delete("categorias", id); });
}
export async function criarCategoriasPadrao(modulo) {
  const existentes = new Set(state.categorias.filter(c => c.modulo === modulo).map(c => norm(c.nome)));
  const faltam = (CATEGORIAS_PADRAO[modulo] || []).filter(([nome]) => !existentes.has(norm(nome)));
  return B().transact(async tx => {
    faltam.forEach(([nome, cor]) => tx.set("categorias", B().newId("categorias"), { nome, cor, descricao: "", modulo, criadoPor: state.user?.uid || "", criadoEm: B().now() }));
  });
}

// Locais: cada estoque (materiais, bebidas, patrimônio) tem a sua lista.
// O mesmo armário pode existir em mais de uma, cada um com o seu cadastro.
const ordemDoNome = nome => { const n = String(nome).match(/[0-9]+/); return n ? Number(n[0]) : 900; };
const itensNoLocal = (modulo, nome) => itens(modulo).filter(i => norm(i.localizacao) === norm(nome));
const nomesDosItens = modulo => [...new Map(itens(modulo).map(i => limpar(i.localizacao)).filter(Boolean).map(n => [norm(n), n])).values()];
const novoLocal = (modulo, nome, descricao = "", ordem) => ({ nome, descricao, ordem: ordem ?? ordemDoNome(nome), modulo, criadoEm: B().now() });

// modulo: estoque atual do local; form.modulo (opcional): para onde o local vai.
export async function salvarLocal(modulo, id, form, nomeAntigo) {
  const nome = limpar(form.nome), destino = MODULOS[form.modulo] ? form.modulo : modulo;
  if (!nome) throw falha("Informe o nome do local.");
  const repetido = state.locais.find(l => l.id !== id && moduloLocal(l) === destino && norm(l.nome) === norm(nome));
  if (repetido) throw falha(`O local "${repetido.nome}" já existe em ${MODULOS[destino].titulo}.`);
  if (destino !== modulo && nomeAntigo && itensNoLocal(modulo, nomeAntigo).length) {
    throw falha(`Ainda há itens de ${MODULOS[modulo].titulo} em "${nomeAntigo}". Transfira esses itens antes de mudar o local de estoque.`);
  }
  const afetados = nomeAntigo && norm(nomeAntigo) !== norm(nome) ? itensNoLocal(modulo, nomeAntigo) : [];
  if (afetados.length > 450) throw falha("Esse local tem itens demais para renomear de uma vez.");
  return B().transact(async tx => {
    const dados = { nome, descricao: limpar(form.descricao), ordem: ordemDoNome(nome), modulo: destino };
    if (id) tx.update("locais", id, dados); else tx.set("locais", B().newId("locais"), { ...dados, criadoEm: B().now() });
    afetados.forEach(i => tx.update(MODULOS[modulo].col, i.id, { localizacao: nome, atualizadoEm: B().now() }));
  });
}
export async function cadastrarLocaisDosItens(modulo) {
  const registrados = new Set(state.locais.filter(l => moduloLocal(l) === modulo).map(l => norm(l.nome)));
  const nomes = nomesDosItens(modulo).filter(n => !registrados.has(norm(n))).sort(ordenarPt);
  if (!nomes.length) return 0;
  await B().transact(async tx => { nomes.forEach(nome => tx.set("locais", B().newId("locais"), novoLocal(modulo, nome))); });
  return nomes.length;
}
export async function excluirLocal(id) {
  const l = state.locais.find(x => x.id === id);
  if (!l) return;
  if (itensNoLocal(moduloLocal(l), l.nome).length) throw falha("Esse local ainda tem itens. Transfira os itens antes de excluir.");
  return B().transact(async tx => { tx.delete("locais", id); });
}

// Edição em massa
export async function alterarEmMassa(modulo, ids, campo, valor) {
  const m = MODULOS[modulo], lista = ids.map(id => item(modulo, id)).filter(Boolean);
  if (!lista.length) return;
  if (lista.length > 240) throw falha("Selecione no máximo 240 itens por vez.");
  const v = campo === "minimo" ? Math.max(0, numero(valor)) : limpar(valor);
  if (campo !== "minimo" && !v) throw falha("Escolha um valor.");
  return B().transact(async tx => {
    lista.forEach(i => {
      tx.update(m.col, i.id, { [campo]: v, atualizadoEm: B().now() });
      if (campo === "localizacao" && norm(i.localizacao) !== norm(v)) {
        tx.set("movimentacoes", B().newId("movimentacoes"), registro({ modulo, tipo: "transferencia", motivo: "Mudança de local em massa",
          itemId: i.id, itemNome: i.nome, unidade: i.unidade || "un", quantidade: numero(i.quantidade), variacao: 0, saldo: numero(i.quantidade), origem: i.localizacao || "", destino: v }));
      }
    });
  });
}

// Cadastro automático de locais e categorias
// Todo local ou categoria usado por algum item passa a existir como cadastro do estoque dele.
// Locais antigos (sem estoque) vão para o estoque dos itens guardados neles; se guardam itens
// de mais de um estoque, ganham uma cópia em cada um; vazios ficam em Materiais.
const CORES_AUTO = ["#13325b", "#1f5f8b", "#157347", "#6b7d2b", "#b08a3e", "#a14e1c", "#7a1f3d", "#5b4a8b", "#64748b"];
let sincronizando = false;
export async function sincronizarCadastros() {
  if (sincronizando) return 0;
  sincronizando = true;
  try {
    const reg = Object.fromEntries(TODOS_MODULOS.map(m => [m, new Set(state.locais.filter(l => l.modulo && moduloLocal(l) === m).map(l => norm(l.nome)))]));
    const separar = state.locais.filter(l => !l.modulo || !MODULOS[l.modulo]).map(l => {
      const mods = TODOS_MODULOS.filter(m => itensNoLocal(m, l.nome).length);
      const destinos = mods.length ? mods : ["materiais"];
      destinos.forEach(m => reg[m].add(norm(l.nome)));
      return { l, destinos };
    });
    const novosLocais = TODOS_MODULOS.flatMap(m => nomesDosItens(m).filter(n => !reg[m].has(norm(n))).map(nome => ({ modulo: m, nome })));
    const novasCats = [];
    TODOS_MODULOS.forEach(m => {
      const regCat = new Set(state.categorias.filter(c => (c.modulo || "materiais") === m).map(c => norm(c.nome)));
      new Map(itens(m).map(i => limpar(i.categoria)).filter(Boolean).map(n => [norm(n), n])).forEach((nome, k) => { if (!regCat.has(k)) { regCat.add(k); novasCats.push({ modulo: m, nome }); } });
    });
    if (!separar.length && !novosLocais.length && !novasCats.length) return 0;
    await B().transact(async tx => {
      // Lê os locais antigos dentro da transação: se outra sessão já os separou, não separa de novo.
      const atuais = await Promise.all(separar.slice(0, 80).map(async x => ({ ...x, s: await tx.get("locais", x.l.id) })));
      atuais.filter(x => x.s.exists && !x.s.data.modulo).forEach(({ l, destinos }) => {
        tx.update("locais", l.id, { modulo: destinos[0] });
        destinos.slice(1).forEach(m => tx.set("locais", B().newId("locais"), novoLocal(m, l.nome, l.descricao || "", l.ordem)));
      });
      novosLocais.slice(0, 120).forEach(({ modulo, nome }) => tx.set("locais", B().newId("locais"), novoLocal(modulo, nome)));
      novasCats.slice(0, 120).forEach((c, i) => tx.set("categorias", B().newId("categorias"), { nome: c.nome, descricao: "", cor: CORES_AUTO[i % CORES_AUTO.length], modulo: c.modulo, criadoPor: state.user?.uid || "", criadoEm: B().now() }));
    });
    return separar.length + novosLocais.length + novasCats.length;
  } finally { sincronizando = false; }
}

// Eventos: saída, retorno conferido e relatório
export async function salvarEvento(id, form) {
  const dados = { nome: limpar(form.nome), data: form.data || "", local: limpar(form.local), responsavel: limpar(form.responsavel), observacao: limpar(form.observacao) };
  if (!dados.nome) throw falha("Informe o nome do evento.");
  if (!dados.data) throw falha("Informe a data do evento.");
  return B().transact(async tx => {
    if (id) { const s = await tx.get("eventos", id); if (!s.exists) throw falha("Esse evento foi excluído."); tx.update("eventos", id, { ...dados, atualizadoEm: B().now() }); return id; }
    const novo = B().newId("eventos");
    tx.set("eventos", novo, { ...dados, status: "planejado", itens: [], guias: [], ...usuario(), criadoEm: B().now(), atualizadoEm: B().now() });
    return novo;
  });
}
export async function cancelarEvento(id) {
  return B().transact(async tx => {
    const s = await tx.get("eventos", id);
    if (!s.exists) return;
    if (s.data.status !== "planejado") throw falha("Só dá para cancelar um evento antes da saída dos itens.");
    tx.update("eventos", id, { status: "cancelado", atualizadoEm: B().now() });
  });
}

// linhas: [{ modulo, itemId, voltou, quebrou, perdeu }]; o que sobra conta como consumido.
export async function conferirRetorno(eventoId, linhas, observacao) {
  return B().transact(async tx => {
    const guia = await proximaGuia(tx);
    const s = await tx.get("eventos", eventoId);
    if (!s.exists) throw falha("Esse evento foi excluído.");
    const ev = s.data;
    if (ev.status !== "em_andamento") throw falha("Esse evento não tem itens fora para conferir.");
    const lista = (ev.itens || []).map(x => ({ ...x, lotes: [...(x.lotes || [])] }));
    const docs = {};
    for (const x of lista) {
      const l = linhas.find(y => y.modulo === x.modulo && y.itemId === x.itemId) || {};
      x.voltou = Math.max(0, numero(l.voltou)); x.quebrou = Math.max(0, numero(l.quebrou)); x.perdeu = Math.max(0, numero(l.perdeu));
      if (x.voltou + x.quebrou + x.perdeu > numero(x.saiu)) throw falha(`"${x.itemNome}": saíram ${numero(x.saiu)}, mas a conferência soma ${x.voltou + x.quebrou + x.perdeu}.`);
      x.consumiu = numero(x.saiu) - x.voltou - x.quebrou - x.perdeu;
      if (x.voltou > 0 && !docs[`${x.modulo}/${x.itemId}`]) {
        const d = await tx.get(MODULOS[x.modulo].col, x.itemId);
        if (!d.exists) throw falha(`"${x.itemNome}" foi excluído do estoque; não dá para devolver. Zere o "voltou" dele.`);
        docs[`${x.modulo}/${x.itemId}`] = { id: x.itemId, ...d.data };
      }
    }
    const devolvidos = lista.filter(x => x.voltou > 0);
    const guiaId = devolvidos.length ? B().newId("guias") : null;
    const comum = { evento: ev.nome, eventoId, guiaId: guiaId || undefined, guiaNumero: guiaId ? guia.numero : undefined, observacao: limpar(observacao) };
    const linhasGuia = [];
    devolvidos.forEach(x => {
      const m = MODULOS[x.modulo], it = docs[`${x.modulo}/${x.itemId}`];
      let rotulo = "";
      if (m.perecivel) {
        let resta = x.voltou;
        [...x.lotes].sort((a, b) => String(b.validade || "9999").localeCompare(String(a.validade || "9999"))).forEach(lt => {
          const v = Math.min(resta, numero(lt.quantidade)); if (v > 0) { porNoLote(it, lt.validade || null, v); resta -= v; }
        });
        if (resta > 0) porNoLote(it, null, resta);
        it.quantidade = totalLotes(it);
        rotulo = "Lotes de origem";
      } else it.quantidade = numero(it.quantidade) + x.voltou;
      tx.set("movimentacoes", B().newId("movimentacoes"), registro({ ...comum, modulo: x.modulo, tipo: "entrada", motivo: "Retorno de evento",
        itemId: x.itemId, itemNome: x.itemNome, unidade: x.unidade || "un", quantidade: x.voltou, variacao: x.voltou, saldo: it.quantidade, origem: it.localizacao || "" }));
      linhasGuia.push({ modulo: x.modulo, itemId: x.itemId, itemNome: x.itemNome, unidade: x.unidade || "un", quantidade: x.voltou, lote: rotulo, origem: it.localizacao || "" });
    });
    Object.entries(docs).forEach(([k, it]) => {
      const m = MODULOS[k.split("/")[0]];
      tx.update(m.col, it.id, limpo(m.perecivel ? { lotes: it.lotes || [], quantidade: it.quantidade, atualizadoEm: B().now() } : { quantidade: it.quantidade, atualizadoEm: B().now() }));
    });
    lista.forEach(x => [["quebrou", "Quebrou no evento"], ["perdeu", "Perdido no evento"]].forEach(([campo, motivo]) => {
      if (x[campo] > 0) tx.set("movimentacoes", B().newId("movimentacoes"), registro({ ...comum, modulo: x.modulo, tipo: "perda", motivo,
        itemId: x.itemId, itemNome: x.itemNome, unidade: x.unidade || "un", quantidade: x[campo], variacao: 0, saldo: numero(docs[`${x.modulo}/${x.itemId}`]?.quantidade ?? item(x.modulo, x.itemId)?.quantidade), origem: x.origem || "" }));
    }));
    if (guiaId) {
      tx.set("contadores", "guias", { ano: guia.ano, seq: guia.seq });
      tx.set("guias", guiaId, registro(limpo({ numero: guia.numero, ano: guia.ano, seq: guia.seq, tipo: "entrada", motivo: "Retorno de evento", evento: ev.nome, eventoId,
        responsavel: ev.responsavel, observacao: limpar(observacao), linhas: linhasGuia, totalItens: linhasGuia.length })));
    }
    tx.update("eventos", eventoId, limpo({ itens: lista, status: "concluido", concluidoEm: B().now(), observacaoRetorno: limpar(observacao), guiaRetorno: guiaId ? guia.numero : null, guias: [...(ev.guias || []), ...(guiaId ? [guia.numero] : [])], atualizadoEm: B().now() }));
    return { ...ev, id: eventoId, itens: lista, status: "concluido", guiaRetorno: guiaId ? guia.numero : null };
  });
}

// Fotos (miniatura no item, foto maior em "fotos")
export async function salvarFoto(modulo, id, { miniatura, foto }) {
  const m = MODULOS[modulo];
  return B().transact(async tx => {
    const s = await tx.get(m.col, id);
    if (!s.exists) throw falha("Esse item foi excluído.");
    tx.update(m.col, id, { foto: miniatura, atualizadoEm: B().now() });
    tx.set("fotos", `${modulo}__${id}`, { modulo, itemId: id, dataUrl: foto, usuarioId: state.user?.uid || "", atualizadoEm: B().now() });
  });
}
export async function removerFoto(modulo, id) {
  const m = MODULOS[modulo];
  return B().transact(async tx => {
    const s = await tx.get(m.col, id);
    if (s.exists) tx.update(m.col, id, { foto: null, atualizadoEm: B().now() });
    tx.delete("fotos", `${modulo}__${id}`);
  });
}
