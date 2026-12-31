// Painel lateral de um item: saldo, lotes, dados do cadastro e linha do tempo.
import { MODULOS, TIPOS_MOV, statusItem, STATUS_ROTULO, statusValidade, lotesOrdenados, tipoMov } from "../modulos.js";
import { item, onChange, historicoDoItem, corCategoria, obterFoto } from "../store.js";
import { esc, numero, fmtNum, fmtData, fmtDataHora, debounce } from "../util.js";
import { abrir, ic, icones, menu, toast, erro, ocupado } from "../ui.js";
import { corrigirValidade } from "../ops.js";
import { acoesItem } from "./estoque.js";
import { acoesBem, acaoBem } from "./acoes-bem.js";
import { abrirMovimentacao } from "./nova-movimentacao.js";
import { formItem, formBem } from "./formularios.js";

export const SITUACAO_CLASSE = { "Em uso": "badge-ok", "Em depósito": "badge-info", "Emprestado": "badge-warn", "Em manutenção": "badge-warn", "Baixado": "badge-danger" };

// Uma linha da linha do tempo (também usada no histórico geral).
export function linhaTempo(mv, { mostrarItem = false } = {}) {
  const tipo = tipoMov(mv), t = TIPOS_MOV[tipo] || TIPOS_MOV.ajuste, v = numero(mv.variacao);
  const rota = mv.destino && tipo !== "manutencao" ? `${esc(mv.origem || "—")} → ${esc(mv.destino)}` : esc(mv.origem || "");
  const meta = [fmtDataHora(mv.criadoEm), mv.usuarioEmail, mv.guiaNumero ? `Guia ${mv.guiaNumero}` : "", mv.evento, rota].filter(Boolean).join(" · ");
  return `<div class="tl-item">
    <span class="tl-icon ${t.classe}">${ic(t.icone)}</span>
    <div class="grow"><div class="tl-title">${mostrarItem ? `${esc(mv.itemNome)} · ` : ""}${esc(mv.motivo || t.rotulo)}</div><div class="tl-meta">${meta}</div></div>
    <div class="tl-qty ${v > 0 ? "pos" : v < 0 ? "neg" : ""}">${v ? `${v > 0 ? "+" : ""}${fmtNum(v)}` : t.rotulo}<div class="tl-meta">${v ? `saldo ${fmtNum(mv.saldo)}` : ""}</div></div>
  </div>`;
}

export function abrirDetalhe(modulo, id) {
  const m = MODULOS[modulo];
  let historico = null, desligar = null, fotoGrande, fotoDe = item(modulo, id)?.foto;
  const dlg = abrir({ tipo: "sheet", classe: "lg", eyebrow: m.titulo, titulo: "…", corpo: `<div id="d-corpo" class="stack"></div>`, onClose: () => desligar?.() });
  const corpo = dlg.el.querySelector("#d-corpo");
  const carregar = () => historicoDoItem(id).then(h => { historico = h; render(); }).catch(err => { console.error(err); historico = []; render(); });
  const recarregar = debounce(carregar, 400);
  desligar = onChange(ch => { if (ch.has(modulo)) render(); if (ch.has("movimentacoes")) recarregar(); });

  function render() {
    const it = item(modulo, id);
    const titulo = it ? (m.unico ? it.descricao : it.nome) : "Cadastro excluído";
    dlg.el.querySelector(".dlg-title").textContent = titulo;
    dlg.el.querySelector(".dlg-eyebrow").textContent = m.unico && it ? `Patrimônio · Tombamento ${it.tombamento}` : m.titulo;
    if (!it) { corpo.innerHTML = `<div class="aviso">${ic("info")}<span>Esse cadastro foi excluído. O histórico abaixo continua disponível.</span></div>${blocoHistorico()}`; return icones(); }
    if (it.foto !== fotoDe) { fotoDe = it.foto; fotoGrande = undefined; }
    corpo.innerHTML = m.unico ? corpoBem(it) : corpoEstoque(it);
    icones();
  }

  function blocoHistorico() {
    return `<section class="card"><div class="card-head"><div><h3 class="card-title">Histórico</h3><p class="card-sub">Entradas, saídas, transferências e ajustes deste item</p></div></div>
      <div class="card-body" style="padding-top:6px">${historico === null ? '<div class="skeleton" style="height:40px"></div>' : historico.length ? `<div class="timeline">${historico.map(mv => linhaTempo(mv)).join("")}</div>` : '<p class="muted small">Nenhuma movimentação registrada.</p>'}</div></section>`;
  }

  function corpoEstoque(it) {
    const st = statusItem(it), [rot, cls] = STATUS_ROTULO[st], val = m.perecivel ? statusValidade(it) : null;
    const lotes = m.perecivel ? lotesOrdenados(it) : [];
    return `
      <div class="row" style="flex-wrap:wrap;gap:6px"><span class="badge ${cls}">${rot}</span><span class="tag-cat"><span class="dot" style="background:${esc(corCategoria(modulo, it.categoria))}"></span>${esc(it.categoria || "Sem categoria")}</span><span class="badge badge-outline">${ic("map-pin")}${esc(it.localizacao || "Sem local")}</span>${val ? `<span class="badge ${val.classe}">${esc(val.rotulo)}</span>` : ""}</div>
      ${blocoFoto(it)}
      <div class="stats">
        <div><span>Saldo</span><b>${fmtNum(it.quantidade)}</b><small>${esc(it.unidade || "un")}</small></div>
        <div><span>Mínimo</span><b>${fmtNum(it.minimo)}</b><small>${numero(it.minimo) ? "alerta abaixo disso" : "sem alerta"}</small></div>
        <div><span>${m.perecivel ? "Lotes" : "Atualizado"}</span><b class="${m.perecivel ? "" : "menor"}">${m.perecivel ? lotes.length : fmtData(it.atualizadoEm)}</b><small>${m.perecivel ? "com saldo" : "última alteração"}</small></div>
      </div>
      <div class="acoes-item">
        <button class="btn btn-secondary btn-sm" type="button" data-mov="entrada">${ic("arrow-down-left")}Entrada</button>
        <button class="btn btn-secondary btn-sm" type="button" data-mov="saida">${ic("arrow-up-right")}Saída</button>
        <button class="btn btn-secondary btn-sm" type="button" data-mov="transferencia">${ic("arrow-right-left")}Transferir</button>
        <button class="btn btn-secondary btn-sm" type="button" data-mov="ajuste">${ic("sliders-horizontal")}Ajustar</button>
      </div>
      <div class="row"><button class="btn btn-ghost btn-sm" type="button" data-editar>${ic("pencil")}Editar cadastro</button><button class="btn btn-ghost btn-sm" type="button" data-mais>${ic("ellipsis")}Mais ações</button></div>
      ${m.perecivel ? `<section class="card"><div class="card-head"><div><h3 class="card-title">Lotes</h3><p class="card-sub">As saídas usam primeiro o que vence antes</p></div></div>
        <div class="card-body" style="padding-top:8px">${lotes.length ? `<table class="tbl"><thead><tr><th>Validade</th><th>Situação</th><th class="num">Quantidade</th><th class="col-acoes"></th></tr></thead><tbody>${lotes.map(l => {
          const sv = statusValidade({ lotes: [l] });
          return `<tr><td class="mono">${l.validade ? fmtData(l.validade) : "Sem validade"}</td><td>${sv ? `<span class="badge ${sv.classe}">${esc(sv.tipo === "ok" ? "No prazo" : sv.rotulo)}</span>` : '<span class="muted">—</span>'}</td><td class="num">${fmtNum(l.quantidade)} <span class="muted small">${esc(it.unidade || "un")}</span></td><td class="col-acoes"><button class="btn btn-ghost btn-sm" type="button" data-lote="${l.id}">${ic("calendar-clock")}Corrigir validade</button></td></tr>`;
        }).join("")}</tbody></table>` : '<p class="muted small">Sem saldo. Registre uma entrada para criar um lote.</p>'}</div></section>` : ""}
      <section class="card"><div class="card-body"><dl class="kv">
        <dt>Categoria</dt><dd>${esc(it.categoria || "—")}</dd><dt>Local</dt><dd>${esc(it.localizacao || "—")}</dd><dt>Unidade</dt><dd>${esc(it.unidade || "un")}</dd>
        ${m.perecivel ? `<dt>Marca</dt><dd>${esc(it.marca || "—")}</dd><dt>Apresentação</dt><dd>${esc(it.apresentacao || "—")}</dd>` : ""}
        <dt>Observação</dt><dd>${esc(it.observacao || "—")}</dd><dt>Cadastrado em</dt><dd>${fmtData(it.criadoEm)}</dd>
      </dl></div></section>
      ${blocoHistorico()}`;
  }

  // Foto maior: a miniatura aparece na hora e é trocada pela versão grande quando ela chega.
  function blocoFoto(it) {
    if (!it.foto) return "";
    if (fotoGrande === undefined) {
      fotoGrande = null;
      obterFoto(modulo, id).then(url => { fotoGrande = url; const img = corpo.querySelector(".foto-grande img"); if (url && img) img.src = url; });
    }
    return `<button type="button" class="foto-grande" data-ampliar aria-label="Ampliar foto"><img src="${esc(fotoGrande || it.foto)}" alt="Foto de ${esc(m.unico ? it.descricao : it.nome)}" /></button>`;
  }

  function corpoBem(b) {
    return `
      ${blocoFoto(b)}
      <div class="row" style="flex-wrap:wrap;gap:6px"><span class="badge ${SITUACAO_CLASSE[b.situacao] || ""}">${esc(b.situacao || "Em uso")}</span><span class="badge badge-outline">Estado: ${esc(b.estado || "—")}</span><span class="badge badge-outline">${ic("map-pin")}${esc(b.localizacao || "Sem local")}</span></div>
      <div class="row" style="flex-wrap:wrap">${b.situacao === "Baixado" ? "" : `
        <button class="btn btn-secondary btn-sm" type="button" data-bem="transferencia">${ic("arrow-right-left")}Transferir</button>
        ${b.situacao === "Em manutenção" ? `<button class="btn btn-secondary btn-sm" type="button" data-bem="retorno">${ic("undo-2")}Registrar retorno</button>` : b.situacao === "Emprestado" ? "" : `<button class="btn btn-secondary btn-sm" type="button" data-bem="manutencao">${ic("wrench")}Manutenção</button>`}
        <button class="btn btn-ghost btn-sm" type="button" data-editar>${ic("pencil")}Editar</button>`}
        <button class="btn btn-ghost btn-icon btn-sm" type="button" data-mais aria-label="Mais ações">${ic("ellipsis")}</button></div>
      <section class="card"><div class="card-body"><dl class="kv">
        <dt>Tombamento</dt><dd class="mono">${esc(b.tombamento)}</dd><dt>Categoria</dt><dd>${esc(b.categoria || "—")}</dd>
        <dt>Marca / modelo</dt><dd>${esc([b.marca, b.modelo].filter(Boolean).join(" · ") || "—")}</dd><dt>Nº de série</dt><dd class="mono">${esc(b.numeroSerie || "—")}</dd>
        <dt>Local</dt><dd>${esc(b.localizacao || "—")}</dd><dt>Responsável</dt><dd>${esc(b.responsavel || "—")}</dd>
        <dt>Aquisição</dt><dd>${b.dataAquisicao ? fmtData(b.dataAquisicao) : "—"}</dd><dt>Valor</dt><dd>${b.valor != null && b.valor !== "" ? numero(b.valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—"}</dd>
        <dt>Observação</dt><dd>${esc(b.observacao || "—")}</dd>
      </dl></div></section>
      ${blocoHistorico()}`;
  }

  corpo.addEventListener("click", e => {
    const t = e.target.closest("button"); if (!t) return;
    const it = item(modulo, id); if (!it) return;
    if (t.dataset.mov) {
      const q = t.dataset.mov === "transferencia" ? numero(it.quantidade) : 1;
      return abrirMovimentacao({ tipo: t.dataset.mov, linhas: [{ modulo, itemId: id, quantidade: q, contagem: numero(it.quantidade), loteId: t.dataset.mov === "ajuste" ? lotesOrdenados(it)[0]?.id : undefined }] });
    }
    if (t.hasAttribute("data-editar")) return m.unico ? formBem(it) : formItem(modulo, it);
    if (t.hasAttribute("data-ampliar")) return abrir({ classe: "foto-modal", titulo: m.unico ? it.descricao : it.nome, corpo: `<img src="${esc(fotoGrande || it.foto)}" alt="" style="width:100%;border-radius:10px" />` });
    if (t.hasAttribute("data-mais")) return menu(t, (m.unico ? acoesBem(it) : acoesItem(modulo, it)).filter(o => o === "-" || !String(o.rotulo).startsWith("Ver detalhes")));
    if (t.dataset.bem) return acaoBem(it, t.dataset.bem);
    if (t.dataset.lote) {
      const lote = (it.lotes || []).find(l => l.id === t.dataset.lote);
      const d = abrir({ classe: "sm", titulo: "Corrigir validade", sub: `${esc(it.nome)} · ${fmtNum(lote?.quantidade)} ${esc(it.unidade || "un")}`,
        corpo: `<div class="field"><label for="cv">Validade</label><input class="input" type="date" id="cv" value="${esc(lote?.validade || "")}" /><span class="hint">Deixe em branco se o lote não tem validade.</span></div>`,
        rodape: `<button class="btn btn-secondary" type="button" data-fechar>Cancelar</button><button class="btn btn-primary" type="button" data-ok>Salvar</button>` });
      d.el.querySelector("[data-ok]").addEventListener("click", ev => ocupado(ev.currentTarget, async () => {
        try { await corrigirValidade(modulo, id, t.dataset.lote, d.el.querySelector("#cv").value); d.fechar(); toast("Validade corrigida."); } catch (err) { erro(err); }
      }));
    }
  });

  render();
  carregar();
  return dlg;
}
