// Lista de estoque: a mesma tela atende Materiais e Bebidas.
import { MODULOS, statusItem, STATUS_ROTULO, statusValidade, lotesOrdenados } from "../modulos.js";
import { state, itens, item, categorias, locais, corCategoria, disponivel } from "../store.js";
import { esc, numero, norm, fmtNum, plural, ordenarPt, soma } from "../util.js";
import { ic, icones, menu, confirmar, toast, erro, vazio, abrir, opcoes, ocupado } from "../ui.js";
import { ajusteRapido, excluirItem, alterarEmMassa, criarCategoriasPadrao } from "../ops.js";
import { formItem, formBem, formEmprestimo } from "./formularios.js";
import { abrirDetalhe } from "./detalhe.js";
import { abrirMovimentacao } from "./nova-movimentacao.js";

const POR_PAGINA = 50;

export function avisoRegras(m) {
  return `<div class="aviso">${ic("lock")}<div><b>O módulo ${esc(m.titulo)} ainda não está liberado no Firebase.</b><br>Publique as regras novas do arquivo <span class="mono">firestore.rules</span> no console do Firebase (Firestore Database → Regras) para começar a usar.</div></div>`;
}

export function criarViewEstoque(modulo) {
  const m = MODULOS[modulo];
  const filtros = { busca: "", categoria: "", local: "", status: "" };
  const ordem = { campo: "nome", dir: 1 };
  const sel = new Set();
  let pagina = 0;

  function lista() {
    const termo = norm(filtros.busca);
    return itens(modulo).filter(i => {
      if (filtros.categoria && norm(i.categoria) !== norm(filtros.categoria)) return false;
      if (filtros.local && norm(i.localizacao) !== norm(filtros.local)) return false;
      if (filtros.status === "atencao" && !["zerado", "baixo", "atencao"].includes(statusItem(i))) return false;
      if (filtros.status === "vencendo" && statusValidade(i)?.tipo !== "vencendo") return false;
      if (filtros.status === "vencido" && statusValidade(i)?.tipo !== "vencido") return false;
      if (termo && ![i.nome, i.categoria, i.localizacao, i.observacao, i.marca, i.apresentacao].some(v => norm(v).includes(termo))) return false;
      return true;
    }).sort((a, b) => {
      const c = ordem.campo;
      if (c === "quantidade") return ordem.dir * (numero(a.quantidade) - numero(b.quantidade));
      if (c === "validade") return ordem.dir * String(statusValidade(a)?.validade || "9999").localeCompare(String(statusValidade(b)?.validade || "9999"));
      return ordem.dir * ordenarPt(a[c] || "", b[c] || "") || ordenarPt(a.nome, b.nome);
    });
  }

  function montar(el, params) {
    Object.assign(filtros, { categoria: params.categoria || "", local: params.local || "", status: params.status || "", busca: params.busca || "" });
    pagina = 0; sel.clear();
    el.innerHTML = `
      <div class="page-head">
        <div><h1 class="page-title">${esc(m.titulo)}</h1><p class="page-sub" id="e-resumo">&nbsp;</p></div>
        <div class="page-actions">
          <button class="btn btn-secondary" type="button" data-acao="movimentar">${ic("arrow-right-left")}Movimentar</button>
          <button class="btn btn-primary" type="button" data-acao="novo">${ic("plus")}Cadastrar ${esc(m.singular)}</button>
        </div>
      </div>
      <div id="e-aviso"></div>
      <div class="toolbar">
        <label class="input-icon"><span class="sr-only">Buscar</span>${ic("search")}<input class="input" type="search" id="e-busca" placeholder="Buscar por nome, categoria, local…" value="${esc(filtros.busca)}" autocomplete="off" /></label>
        <select class="select" id="e-cat" aria-label="Categoria"></select>
        <select class="select" id="e-local" aria-label="Local"></select>
        <div class="chips" id="e-status"></div>
      </div>
      <div class="card table-card">
        <div class="table-scroll"><table class="tbl cartoes"><thead id="e-thead"></thead><tbody id="e-tbody"></tbody></table></div>
        <div id="e-vazio"></div>
        <div class="table-foot" id="e-foot"></div>
      </div>
      <div id="e-bulk"></div>`;

    const busca = el.querySelector("#e-busca");
    let t; busca.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { filtros.busca = busca.value; pagina = 0; renderizar(); }, 150); });
    el.querySelector("#e-cat").addEventListener("change", e => { filtros.categoria = e.target.value; pagina = 0; renderizar(); });
    el.querySelector("#e-local").addEventListener("change", e => { filtros.local = e.target.value; pagina = 0; renderizar(); });
    el.addEventListener("click", e => clique(e, el));
    el.addEventListener("change", e => {
      if (e.target.matches("[data-sel]")) { e.target.checked ? sel.add(e.target.dataset.sel) : sel.delete(e.target.dataset.sel); renderizar(); }
      if (e.target.matches("#e-sel-todos")) { const ids = pagina_(lista()).map(i => i.id); ids.forEach(id => e.target.checked ? sel.add(id) : sel.delete(id)); renderizar(); }
    });

    function renderizar() { render(el); }
    render(el);
    return { atualizar: () => render(el) };
  }

  const pagina_ = l => l.slice(pagina * POR_PAGINA, pagina * POR_PAGINA + POR_PAGINA);

  function render(el) {
    const todos = itens(modulo), l = lista(), pag = pagina_(l);
    const carregando = state.status[m.col] === "carregando" || state.status[m.col] === undefined;
    if (pagina > 0 && !pag.length) { pagina = 0; return render(el); }
    [...sel].forEach(id => { if (!item(modulo, id)) sel.delete(id); });

    el.querySelector("#e-aviso").innerHTML = disponivel(modulo) ? "" : avisoRegras(m);
    const nLocais = new Set(todos.map(i => norm(i.localizacao)).filter(Boolean)).size;
    el.querySelector("#e-resumo").textContent = carregando ? "Carregando…" : `${plural(todos.length, "item", "itens")} · ${plural(soma(todos, i => i.quantidade), "unidade", "unidades")} · ${plural(nLocais, "local", "locais")}`;

    const cats = categorias(modulo);
    el.querySelector("#e-cat").innerHTML = opcoes(cats.map(c => c.nome), filtros.categoria, "Todas as categorias");
    el.querySelector("#e-local").innerHTML = opcoes(locais(modulo).map(x => x.nome), filtros.local, "Todos os locais");
    const nAtencao = todos.filter(i => ["zerado", "baixo", "atencao"].includes(statusItem(i))).length;
    const chips = [["", "Todos", todos.length], ["atencao", "Atenção", nAtencao]];
    if (m.perecivel) chips.push(["vencendo", "Vencendo", todos.filter(i => statusValidade(i)?.tipo === "vencendo").length], ["vencido", "Vencidos", todos.filter(i => statusValidade(i)?.tipo === "vencido").length]);
    el.querySelector("#e-status").innerHTML = chips.map(([v, r, n]) => `<button type="button" class="chip ${filtros.status === v ? "ativo" : ""}" data-status="${v}">${r}<span class="count">${n}</span></button>`).join("");

    const seta = c => ordem.campo === c ? ic(ordem.dir > 0 ? "chevron-up" : "chevron-down") : "";
    const th = (c, rotulo, cls = "") => `<th class="${cls}"><button type="button" class="row" data-ordem="${c}" style="gap:4px;${cls.includes("num") ? "margin-left:auto" : ""}">${rotulo}${seta(c)}</button></th>`;
    const todosSel = pag.length && pag.every(i => sel.has(i.id));
    el.querySelector("#e-thead").innerHTML = `<tr><th class="col-check"><input type="checkbox" class="check" id="e-sel-todos" aria-label="Selecionar a página" ${todosSel ? "checked" : ""}></th>${th("nome", "Item")}${th("categoria", "Categoria")}${th("localizacao", "Local")}${m.perecivel ? th("validade", "Próxima validade") : ""}${th("quantidade", "Quantidade", "num")}<th class="num">Mínimo</th><th>Status</th><th class="col-acoes"><span class="sr-only">Ações</span></th></tr>`;

    el.querySelector("#e-tbody").innerHTML = pag.map(i => {
      const st = statusItem(i), [rot, cls] = STATUS_ROTULO[st], val = m.perecivel ? statusValidade(i) : null;
      const sub = m.perecivel ? [i.marca, i.apresentacao].filter(Boolean).join(" · ") : i.observacao;
      const nLotes = m.perecivel ? lotesOrdenados(i).length : 0;
      const meta = [`<span class="tag-cat"><span class="dot" style="background:${esc(corCategoria(modulo, i.categoria))}"></span>${esc(i.categoria || "Sem categoria")}</span>`, esc(i.localizacao || "—")];
      if (st !== "ok") meta.push(`<span class="badge ${cls}">${rot}</span>`);
      if (val && val.tipo !== "ok") meta.push(`<span class="badge ${val.classe}">${esc(val.rotulo)}</span>`);
      return `<tr class="${sel.has(i.id) ? "selecionada" : ""}">
        <td class="col-check"><input type="checkbox" class="check" data-sel="${i.id}" aria-label="Selecionar ${esc(i.nome)}" ${sel.has(i.id) ? "checked" : ""}></td>
        <td class="col-main"><div class="item-cell"><span class="foto-thumb ${i.foto ? "" : "vazia"}">${i.foto ? `<img src="${esc(i.foto)}" alt="" loading="lazy" />` : ic(m.icone)}</span><div class="grow"><button type="button" class="item-link" data-abrir="${i.id}">${esc(i.nome)}</button>${sub ? `<div class="cell-sub truncate">${esc(sub)}</div>` : ""}<div class="cell-meta so-mobile">${meta.join('<span class="sep-dot">·</span>')}</div></div></div></td>
        <td data-label="Categoria"><span class="tag-cat"><span class="dot" style="background:${esc(corCategoria(modulo, i.categoria))}"></span>${esc(i.categoria || "Sem categoria")}</span></td>
        <td data-label="Local" class="nowrap">${esc(i.localizacao || "—")}</td>
        ${m.perecivel ? `<td data-label="Validade">${val ? `<span class="badge ${val.classe}">${esc(val.rotulo)}</span>${nLotes > 1 ? ` <span class="muted small">+${nLotes - 1} ${nLotes - 1 === 1 ? "lote" : "lotes"}</span>` : ""}` : '<span class="muted">—</span>'}</td>` : ""}
        <td class="num col-qty"><span class="qty">${modulo === "materiais" ? `<button class="qty-btn" type="button" data-qtd="-1" data-id="${i.id}" aria-label="Tirar 1 de ${esc(i.nome)}">${ic("minus")}</button>` : ""}<span class="qty-valor">${fmtNum(i.quantidade)}<small>${esc(i.unidade || "un")}</small></span>${modulo === "materiais" ? `<button class="qty-btn" type="button" data-qtd="1" data-id="${i.id}" aria-label="Pôr 1 em ${esc(i.nome)}">${ic("plus")}</button>` : ""}</span></td>
        <td class="num" data-label="Mínimo">${numero(i.minimo) ? fmtNum(i.minimo) : '<span class="muted">—</span>'}</td>
        <td data-label="Status"><span class="badge ${cls}">${rot}</span></td>
        <td class="col-acoes"><button class="btn btn-ghost btn-icon btn-sm" type="button" data-menu="${i.id}" aria-label="Ações de ${esc(i.nome)}">${ic("ellipsis")}</button></td>
      </tr>`;
    }).join("");

    const semCats = m.perecivel && !state.categorias.some(c => c.modulo === modulo);
    el.querySelector("#e-vazio").innerHTML = l.length ? "" : carregando ? `<div class="card-body">${'<div class="skeleton" style="height:14px;margin:10px 0"></div>'.repeat(6)}</div>`
      : todos.length ? vazio({ icone: "search-x", titulo: "Nenhum item encontrado", texto: "Nenhum item corresponde aos filtros. Mude a busca ou limpe os filtros.", acao: `<button class="btn btn-secondary btn-sm" type="button" data-acao="limpar">Limpar filtros</button>` })
      : vazio({ icone: m.icone, titulo: modulo === "bebidas" ? "Nenhuma bebida cadastrada" : "Nenhum material cadastrado",
          texto: m.perecivel ? "Cadastre os itens com marca, apresentação e validade. Cada validade vira um lote, e as saídas usam primeiro o que vence antes." : "Cadastre o primeiro material para começar.",
          acao: `${semCats ? `<button class="btn btn-secondary" type="button" data-acao="cats-padrao">${ic("tags")}Criar categorias sugeridas</button> ` : ""}<button class="btn btn-primary" type="button" data-acao="novo">${ic("plus")}Cadastrar ${esc(m.singular)}</button>` });

    const ini = l.length ? pagina * POR_PAGINA + 1 : 0, fim = Math.min(l.length, (pagina + 1) * POR_PAGINA), total = Math.ceil(l.length / POR_PAGINA);
    el.querySelector("#e-foot").innerHTML = l.length ? `<span>${ini}–${fim} de ${fmtNum(l.length)}</span><span class="pager"><button class="btn btn-ghost btn-sm" type="button" data-pag="-1" ${pagina === 0 ? "disabled" : ""}>${ic("chevron-left")}Anterior</button><span class="mono small">${pagina + 1}/${total}</span><button class="btn btn-ghost btn-sm" type="button" data-pag="1" ${pagina >= total - 1 ? "disabled" : ""}>Próxima${ic("chevron-right")}</button></span>` : "";
    el.querySelector("#e-foot").classList.toggle("hidden", !l.length);

    el.querySelector("#e-bulk").innerHTML = sel.size ? `<div class="bulkbar" role="toolbar" aria-label="Ações em massa">
      <b>${plural(sel.size, "selecionado", "selecionados")}</b><span class="sep"></span>
      <button class="btn btn-ghost btn-sm" type="button" data-massa="transferir">${ic("arrow-right-left")}Transferir</button>
      <button class="btn btn-ghost btn-sm" type="button" data-massa="saida">${ic("arrow-up-right")}Saída</button>
      <button class="btn btn-ghost btn-sm" type="button" data-massa="categoria">${ic("tags")}Categoria</button>
      <button class="btn btn-ghost btn-sm" type="button" data-massa="minimo">${ic("gauge")}Mínimo</button>
      <span class="sep"></span><button class="btn btn-ghost btn-sm" type="button" data-massa="limpar">${ic("x")}Limpar</button></div>` : "";
    icones();
  }

  function linhasSel(quantidadeCheia) {
    return [...sel].map(id => item(modulo, id)).filter(Boolean).map(i => ({ modulo, itemId: i.id, quantidade: quantidadeCheia ? numero(i.quantidade) : 1 }));
  }

  async function clique(e, el) {
    const t = e.target.closest("button, a"); if (!t) return;
    const re = () => render(el);
    if (t.dataset.acao === "novo") return formItem(modulo, null, filtros.local ? { localizacao: filtros.local } : {});
    if (t.dataset.acao === "movimentar") return abrirMovimentacao({ modulo });
    if (t.dataset.acao === "limpar") { Object.assign(filtros, { busca: "", categoria: "", local: "", status: "" }); el.querySelector("#e-busca").value = ""; return re(); }
    if (t.dataset.acao === "cats-padrao") return ocupado(t, async () => { try { await criarCategoriasPadrao(modulo); toast("Categorias criadas."); } catch (err) { erro(err); } }, "Criando…");
    if (t.dataset.status !== undefined && t.classList.contains("chip")) { filtros.status = t.dataset.status; pagina = 0; return re(); }
    if (t.dataset.ordem) { ordem.dir = ordem.campo === t.dataset.ordem ? -ordem.dir : 1; ordem.campo = t.dataset.ordem; return re(); }
    if (t.dataset.pag) { pagina += Number(t.dataset.pag); re(); return el.querySelector(".table-card").scrollIntoView({ block: "start", behavior: "smooth" }); }
    if (t.dataset.abrir) return abrirDetalhe(modulo, t.dataset.abrir);
    if (t.dataset.qtd) { try { await ajusteRapido(modulo, t.dataset.id, Number(t.dataset.qtd)); } catch (err) { erro(err, "Não foi possível mudar a quantidade."); } return; }
    if (t.dataset.menu) return menu(t, acoesItem(modulo, item(modulo, t.dataset.menu)));
    if (t.dataset.massa) return massa(t.dataset.massa, re);
  }

  function massa(acao, re) {
    if (acao === "limpar") { sel.clear(); return re(); }
    if (acao === "transferir") return abrirMovimentacao({ tipo: "transferencia", linhas: linhasSel(true) });
    if (acao === "saida") return abrirMovimentacao({ tipo: "saida", linhas: linhasSel(false) });
    const campo = acao === "categoria" ? "categoria" : "minimo";
    const corpo = campo === "categoria"
      ? `<div class="field"><label for="m-v">Nova categoria</label><select class="select" id="m-v">${opcoes(categorias(modulo).map(c => c.nome), "", "Escolha")}</select></div>`
      : `<div class="field"><label for="m-v">Estoque mínimo</label><input class="input mono" type="number" min="0" id="m-v" value="0" /><span class="hint">Vale para os ${sel.size} itens selecionados.</span></div>`;
    const d = abrir({ classe: "sm", titulo: campo === "categoria" ? "Mudar categoria" : "Definir estoque mínimo", sub: plural(sel.size, "item selecionado", "itens selecionados"), corpo,
      rodape: `<button class="btn btn-secondary" type="button" data-fechar>Cancelar</button><button class="btn btn-primary" type="button" data-ok>Aplicar</button>` });
    d.el.querySelector("[data-ok]").addEventListener("click", e => ocupado(e.currentTarget, async () => {
      try { await alterarEmMassa(modulo, [...sel], campo, d.el.querySelector("#m-v").value); d.fechar(); toast(`${plural(sel.size, "item atualizado", "itens atualizados")}.`); sel.clear(); re(); }
      catch (err) { erro(err); }
    }, "Aplicando…"));
  }

  return { montar };
}

// Menu de ações de um item de estoque (usado na lista e no painel de detalhes).
export function acoesItem(modulo, i) {
  if (!i) return [];
  const m = MODULOS[modulo], linha = q => [{ modulo, itemId: i.id, quantidade: q }];
  const lista = [
    { rotulo: "Ver detalhes e histórico", icone: "panel-right-open", acao: () => abrirDetalhe(modulo, i.id) },
    "-",
    { rotulo: "Registrar entrada", icone: "arrow-down-left", acao: () => abrirMovimentacao({ tipo: "entrada", linhas: linha(1) }) },
    { rotulo: "Registrar saída", icone: "arrow-up-right", acao: () => abrirMovimentacao({ tipo: "saida", linhas: linha(1) }) },
    { rotulo: "Transferir de local", icone: "arrow-right-left", acao: () => abrirMovimentacao({ tipo: "transferencia", linhas: linha(numero(i.quantidade)) }) },
    { rotulo: "Ajustar pela contagem", icone: "sliders-horizontal", acao: () => abrirMovimentacao({ tipo: "ajuste", linhas: [{ modulo, itemId: i.id, contagem: numero(i.quantidade) }] }) },
    "-",
    { rotulo: "Editar cadastro", icone: "pencil", acao: () => formItem(modulo, i) }
  ];
  if (modulo === "materiais") lista.push(
    { rotulo: "Emprestar", icone: "handshake", acao: () => formEmprestimo({ modulo: "materiais", itemId: i.id }) },
    { rotulo: "Mover 1 unidade para Patrimônio", icone: "landmark", acao: () => formBem(null, { material: i }) });
  lista.push("-", { rotulo: "Excluir cadastro", icone: "trash-2", perigo: true, acao: async () => {
    if (!await confirmar({ titulo: `Excluir "${i.nome}"?`, mensagem: `O cadastro sai de ${esc(m.titulo)} e a exclusão fica registrada no histórico, com o saldo de ${fmtNum(i.quantidade)} ${esc(i.unidade || "un")}.`, confirmar: "Excluir", perigo: true })) return;
    try { await excluirItem(modulo, i.id); toast("Cadastro excluído."); } catch (err) { erro(err, "Não foi possível excluir."); }
  } });
  return lista;
}
