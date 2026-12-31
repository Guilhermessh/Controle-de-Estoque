// Cadastros auxiliares: categorias (por módulo) e locais.
import { MODULOS } from "../modulos.js";
import { state, itens, categorias, locais } from "../store.js";
import { esc, norm, plural } from "../util.js";
import { ic, icones, menu, toast, erro, confirmar, vazio, ocupado } from "../ui.js";
import { excluirCategoria, criarCategoriasPadrao, excluirLocal, cadastrarLocaisDosItens } from "../ops.js";
import { formCategoria, formLocal } from "./formularios.js";
import { navegar } from "../nav.js";

const ABAS = Object.keys(MODULOS);
const avisoNegado = texto => `<div class="aviso">${ic("lock")}<span>${texto}</span></div>`;

export const categoriasView = {
  montar(el, params) {
    let aba = ABAS.includes(params.modulo) ? params.modulo : "materiais";
    el.innerHTML = `
      <div class="page-head"><div><h1 class="page-title">Categorias</h1><p class="page-sub">Organizam os itens de cada estoque. Um item fica em uma categoria.</p></div>
        <div class="page-actions"><button class="btn btn-primary" type="button" data-acao="nova">${ic("plus")}Nova categoria</button></div></div>
      <div class="tabs" id="c-abas" role="tablist"></div>
      <div id="c-aviso"></div>
      <div id="c-corpo"></div>`;
    const render = () => {
      el.querySelector("#c-abas").innerHTML = ABAS.map(a => `<button class="tab ${a === aba ? "ativo" : ""}" type="button" role="tab" data-aba="${a}">${ic(MODULOS[a].icone)}${MODULOS[a].titulo}<span class="count">${categorias(a).length}</span></button>`).join("");
      const lista = categorias(aba);
      el.querySelector("#c-aviso").innerHTML = state.status.categorias === "negado" ? avisoNegado("As categorias ainda não podem ser gravadas: falta publicar as regras novas no Firebase. A lista abaixo vem dos próprios itens.") : "";
      const contagem = c => itens(aba).filter(i => norm(i.categoria) === norm(c.nome)).length;
      el.querySelector("#c-corpo").innerHTML = lista.length ? `<div class="grid-cards">${lista.map(c => {
        const n = contagem(c);
        return `<article class="card cat-card" style="--cor:${esc(c.cor || "#64748b")}">
          <span class="cat-mark">${ic("tag")}</span>
          <div class="grow"><strong class="truncate" style="display:block">${esc(c.nome)}</strong><p class="truncate">${esc(c.descricao || "Sem descrição")}</p><p class="mono">${plural(n, "item", "itens")}</p></div>
          <button class="btn btn-ghost btn-icon btn-sm" type="button" ${c.legado ? `data-adotar="${esc(c.nome)}"` : `data-menu="${c.id}"`} aria-label="Ações de ${esc(c.nome)}">${ic(c.legado ? "pencil" : "ellipsis")}</button>
        </article>`;
      }).join("")}</div>`
        : `<div class="card">${vazio({ icone: "tags", titulo: `Nenhuma categoria de ${MODULOS[aba].titulo}`, texto: "Comece pelas categorias sugeridas e ajuste os nomes depois, se precisar.",
            acao: `<button class="btn btn-primary" type="button" data-acao="padrao">${ic("sparkles")}Criar categorias sugeridas</button>` })}</div>`;
      icones();
    };
    el.addEventListener("click", async e => {
      const t = e.target.closest("button"); if (!t) return;
      if (t.dataset.aba) { aba = t.dataset.aba; return render(); }
      if (t.dataset.acao === "nova") return formCategoria(aba);
      if (t.dataset.acao === "padrao") return ocupado(t, async () => { try { await criarCategoriasPadrao(aba); toast("Categorias criadas."); } catch (err) { erro(err); } }, "Criando…");
      if (t.dataset.adotar) return formCategoria(aba, { nome: t.dataset.adotar });
      if (t.dataset.menu) {
        const c = state.categorias.find(x => x.id === t.dataset.menu);
        return menu(t, [
          { rotulo: "Editar", icone: "pencil", acao: () => formCategoria(aba, c) },
          { rotulo: "Ver itens", icone: "list", acao: () => navegar(aba === "patrimonio" ? "patrimonio" : aba, { categoria: c.nome }) },
          "-",
          { rotulo: "Excluir", icone: "trash-2", perigo: true, acao: async () => {
            if (!await confirmar({ titulo: `Excluir "${esc(c.nome)}"?`, mensagem: "Só dá para excluir categorias sem itens.", confirmar: "Excluir", perigo: true })) return;
            try { await excluirCategoria(c.id); toast("Categoria excluída."); } catch (err) { erro(err); }
          } }
        ]);
      }
    });
    render();
    return { atualizar: render };
  }
};

// Locais: cada estoque tem a sua lista (mesmo esquema de abas das categorias).
const UNIDADE_ITEM = { materiais: ["material", "materiais"], bebidas: ["bebida", "bebidas"], patrimonio: ["bem", "bens"] };
export const locaisView = {
  montar(el, params) {
    let aba = ABAS.includes(params.modulo) ? params.modulo : "materiais";
    el.innerHTML = `
      <div class="page-head"><div><h1 class="page-title">Locais</h1><p class="page-sub">Onde os itens ficam guardados. Cada estoque tem a sua lista, e só ela aparece nos cadastros e transferências dele.</p></div>
        <div class="page-actions"><button class="btn btn-primary" type="button" data-acao="novo">${ic("plus")}Novo local</button></div></div>
      <div class="tabs" id="l-abas" role="tablist"></div>
      <div id="l-aviso"></div>
      <div id="l-corpo"></div>`;
    const render = () => {
      el.querySelector("#l-abas").innerHTML = ABAS.map(a => `<button class="tab ${a === aba ? "ativo" : ""}" type="button" role="tab" data-aba="${a}">${ic(MODULOS[a].icone)}${MODULOS[a].titulo}<span class="count">${locais(a).length}</span></button>`).join("");
      const lista = locais(aba);
      el.querySelector("#l-aviso").innerHTML = state.status.locais === "negado" ? avisoNegado("Os locais ainda não podem ser gravados: falta publicar as regras novas no Firebase. A lista abaixo vem dos próprios itens.") : "";
      const contar = nome => itens(aba).filter(i => norm(i.localizacao) === norm(nome)).length;
      const [um, varios] = UNIDADE_ITEM[aba];
      el.querySelector("#l-corpo").innerHTML = lista.length ? `<div class="grid-cards">${lista.map(l => {
        const n = contar(l.nome);
        return `<article class="card cat-card" style="--cor:var(--primary)">
          <span class="cat-mark">${ic("map-pin")}</span>
          <div class="grow"><strong class="truncate" style="display:block">${esc(l.nome)}</strong><p class="truncate">${esc(l.descricao || (n ? "" : "Vazio"))}</p><p class="mono">${n ? plural(n, um, varios) : "&nbsp;"}</p></div>
          <button class="btn btn-ghost btn-icon btn-sm" type="button" ${l.registrado ? `data-menu="${l.id}"` : `data-cadastrar="${esc(l.nome)}"`} aria-label="Ações de ${esc(l.nome)}">${ic(l.registrado ? "ellipsis" : "pencil")}</button>
        </article>`;
      }).join("")}</div>` : `<div class="card">${vazio({ icone: "map-pin", titulo: `Nenhum local de ${MODULOS[aba].titulo}`, texto: "Cadastre os armários e salas onde esses itens ficam guardados.",
          acao: `<button class="btn btn-primary" type="button" data-acao="novo">${ic("plus")}Novo local</button>` })}</div>`;
      icones();
    };
    el.addEventListener("click", async e => {
      const t = e.target.closest("button"); if (!t) return;
      if (t.dataset.aba) { aba = t.dataset.aba; return render(); }
      if (t.dataset.acao === "novo") return formLocal(aba);
      if (t.dataset.acao === "importar") return ocupado(t, async () => { try { const n = await cadastrarLocaisDosItens(aba); toast(`${plural(n, "local cadastrado", "locais cadastrados")}.`); } catch (err) { erro(err); } }, "Cadastrando…");
      if (t.dataset.cadastrar) return formLocal(aba, { nome: t.dataset.cadastrar });
      if (t.dataset.menu) {
        const l = state.locais.find(x => x.id === t.dataset.menu);
        return menu(t, [
          { rotulo: "Editar, renomear ou mudar de estoque", icone: "pencil", acao: () => formLocal(aba, l, ({ modulo }) => { if (modulo !== aba) { aba = modulo; render(); } }) },
          { rotulo: `Ver ${UNIDADE_ITEM[aba][1]} aqui`, icone: MODULOS[aba].icone, acao: () => navegar(aba, { local: l.nome }) },
          ...(aba === "patrimonio" ? [] : [{ rotulo: "Fazer inventário", icone: "clipboard-list", acao: () => navegar("inventario", { local: l.nome }) }]),
          "-",
          { rotulo: "Excluir", icone: "trash-2", perigo: true, acao: async () => {
            if (!await confirmar({ titulo: `Excluir "${esc(l.nome)}"?`, mensagem: "Só dá para excluir locais vazios.", confirmar: "Excluir", perigo: true })) return;
            try { await excluirLocal(l.id); toast("Local excluído."); } catch (err) { erro(err); }
          } }
        ]);
      }
    });
    render();
    return { atualizar: render };
  }
};
