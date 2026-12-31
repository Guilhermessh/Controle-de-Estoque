// Formulários de cadastro (abertos em painel lateral ou diálogo).
import { MODULOS, ESTADOS, SITUACOES } from "../modulos.js";
import { state, itens, categorias, locais } from "../store.js";
import { esc, numero, isoDia } from "../util.js";
import { abrir, ic, opcoes, dadosForm, ocupado, toast, erro, icones } from "../ui.js";
import { salvarItem, criarBem, editarBem, criarEmprestimo, salvarCategoria, salvarLocal, salvarFoto, removerFoto, salvarEvento } from "../ops.js";
import { prepararFoto } from "../fotos.js";
import { esquecerFoto } from "../store.js";

// Campo de foto: escolhe, mostra a prévia e só grava junto com o cadastro.
const campoFoto = atual => `<div class="foto-campo">
  <div class="foto-thumb lg" id="foto-prev">${atual ? `<img src="${esc(atual)}" alt="" />` : ic("image")}</div>
  <div class="grow"><span class="label">Foto</span><p class="hint">Ajuda a reconhecer o item na lista. No celular, dá para tirar a foto na hora.</p>
    <div class="row" style="margin-top:8px"><label class="btn btn-secondary btn-sm">${ic("camera")}<span id="foto-rotulo">${atual ? "Trocar foto" : "Escolher foto"}</span><input type="file" accept="image/*" class="sr-only" id="foto-arquivo" /></label><button class="btn btn-ghost btn-sm ${atual ? "" : "hidden"}" type="button" id="foto-remover">${ic("trash-2")}Remover</button></div></div>
</div>`;
function ligarFoto(dlg) {
  const estado = { nova: null, remover: false };
  const prev = dlg.el.querySelector("#foto-prev");
  dlg.el.querySelector("#foto-arquivo").addEventListener("change", async e => {
    const arq = e.target.files[0]; if (!arq) return;
    try {
      estado.nova = await prepararFoto(arq); estado.remover = false;
      prev.innerHTML = `<img src="${estado.nova.miniatura}" alt="" />`;
      dlg.el.querySelector("#foto-rotulo").textContent = "Trocar foto";
      dlg.el.querySelector("#foto-remover").classList.remove("hidden");
    } catch (err) { erro(err, "Não foi possível usar essa imagem."); }
  });
  dlg.el.querySelector("#foto-remover").addEventListener("click", () => {
    estado.nova = null; estado.remover = true;
    prev.innerHTML = ic("image"); icones();
    dlg.el.querySelector("#foto-rotulo").textContent = "Escolher foto";
    dlg.el.querySelector("#foto-remover").classList.add("hidden");
  });
  return async (modulo, id) => {
    if (estado.nova) { await salvarFoto(modulo, id, estado.nova); esquecerFoto(modulo, id); }
    else if (estado.remover) { await removerFoto(modulo, id); esquecerFoto(modulo, id); }
  };
}

const UNIDADES = ["un", "par", "jogo", "caixa", "pacote", "rolo", "garrafa", "lata", "fardo", "pote", "kg", "g", "L", "ml"];
const CORES = ["#13325b", "#1f5f8b", "#157347", "#6b7d2b", "#b08a3e", "#a14e1c", "#b42318", "#7a1f3d", "#5b4a8b", "#64748b"];

const selCategoria = (modulo, atual) => `<div class="row"><select class="select" name="categoria" id="f-categoria">${opcoes(categorias(modulo).map(c => c.nome), atual, "Sem categoria")}</select><button class="btn btn-secondary btn-icon" type="button" data-nova-cat title="Nova categoria" aria-label="Nova categoria">${ic("plus")}</button></div>`;
// Só os locais do estoque do item (materiais, bebidas ou patrimônio); o "+" cadastra um novo ali mesmo.
const selLocal = (modulo, atual) => `<div class="row"><select class="select" name="localizacao" id="f-local" required>${opcoes(locais(modulo).map(l => l.nome), atual, "Escolha o local")}</select><button class="btn btn-secondary btn-icon" type="button" data-novo-local title="Novo local" aria-label="Novo local">${ic("plus")}</button></div>`;
function ligarNovoLocal(dlg, modulo) {
  dlg.el.querySelector("[data-novo-local]")?.addEventListener("click", () => formLocal(modulo, null, ({ nome, modulo: mod }) => {
    if (mod !== modulo) return;
    const sel = dlg.el.querySelector("#f-local");
    sel.innerHTML = opcoes([...new Set([...locais(modulo).map(l => l.nome), nome])], nome, "Escolha o local");
  }));
}
const datalistUnidades = `<datalist id="lista-unidades">${UNIDADES.map(u => `<option value="${u}">`).join("")}</datalist>`;

// Quantidade e unidade num campo só ("12 | un"): a unidade já vem preenchida.
const campoQuantidade = ({ id, rotulo, nome, valor, unidade, dica = "" }) => `<div class="field"><label for="${id}">${rotulo}</label>
  <div class="qtd-un"><input class="input mono" type="number" min="0" step="1" inputmode="numeric" id="${id}" name="${nome}" value="${esc(valor ?? "")}" placeholder="0" /><input class="input" name="unidade" list="lista-unidades" value="${esc(unidade)}" aria-label="Unidade" title="Unidade" />${datalistUnidades}</div>${dica}</div>`;

// O que é opcional fica recolhido; no cadastro novo começa fechado, na edição já abre.
const maisDetalhes = (lista, conteudo, aberto) => `<details class="mais-detalhes"${aberto ? " open" : ""}>
  <summary><span class="grow"><b>Mais detalhes</b><span class="hint">${esc(lista)}</span></span>${ic("chevron-down")}</summary>
  <div class="mais-detalhes-corpo">${conteudo}</div>
</details>`;

// "Salvar e cadastrar outro": grava e reabre o formulário com o mesmo local e categoria.
function ligarOutro(dlg, form) {
  let pedido = false;
  dlg.el.querySelector("#btn-outro")?.addEventListener("click", () => { pedido = true; form.requestSubmit(); });
  return () => { const p = pedido; pedido = false; return p; };
}
const botaoOutro = novo => novo ? `<button class="btn btn-ghost esq" type="button" id="btn-outro">${ic("plus")}Salvar e cadastrar outro</button>` : "";

function ligarNovaCategoria(dlg, modulo) {
  dlg.el.querySelector("[data-nova-cat]")?.addEventListener("click", () => formCategoria(modulo, null, nome => {
    const sel = dlg.el.querySelector("#f-categoria");
    sel.innerHTML = opcoes([...new Set([...categorias(modulo).map(c => c.nome), nome])], nome, "Sem categoria");
  }));
}

// Item de estoque (materiais e bebidas).
// À vista só o que o cadastro precisa: nome, quantidade, local e categoria
// (nas bebidas, também a validade). O resto fica em "Mais detalhes".
export function formItem(modulo, it = null, preset = {}) {
  const m = MODULOS[modulo], novo = !it, v = it || preset, bebida = m.perecivel;
  const unidade = v.unidade || (bebida ? "garrafa" : "un");
  const loteExtra = () => `<div class="lote-linha"><input class="input mono" type="number" min="0" step="1" inputmode="numeric" name="lote-quantidade" placeholder="Quantidade" aria-label="Quantidade" /><input class="input" type="date" name="lote-validade" aria-label="Validade" /><button class="btn btn-ghost btn-icon" type="button" data-rem-lote aria-label="Remover esta validade">${ic("x")}</button></div>`;
  const campoNome = `<div class="field span-2"><label class="req" for="f-nome">Nome</label><input class="input" id="f-nome" name="nome" value="${esc(v.nome || "")}" placeholder="${bebida ? "Ex.: Água mineral sem gás 500 ml" : "Ex.: Taça de cristal para espumante"}" required /></div>`;
  const campoLocal = `<div class="field"><label class="req">Local</label>${selLocal(modulo, v.localizacao)}</div>`;
  const campoCategoria = span => `<div class="field${span ? " span-2" : ""}"><label for="f-categoria">Categoria</label>${selCategoria(modulo, v.categoria)}</div>`;
  const campoMinimo = `<div class="field"><label for="f-min">Estoque mínimo</label><input class="input mono" type="number" min="0" step="1" inputmode="numeric" id="f-min" name="minimo" value="${esc(v.minimo ?? 0)}" /><span class="hint">Abaixo disso, o item aparece em "Precisa de atenção".</span></div>`;
  const campoObs = `<div class="field span-2"><label for="f-obs">Observação</label><textarea class="textarea" id="f-obs" name="observacao" placeholder="Ex.: fica dentro da caixa de madeira">${esc(v.observacao || "")}</textarea></div>`;

  let principal, detalhes, resumo;
  if (!bebida) {
    principal = campoNome
      + campoQuantidade({ id: "f-qtd", rotulo: novo ? "Quantidade" : "Quantidade atual", nome: "quantidade", valor: novo ? v.quantidade : (v.quantidade ?? 0), unidade,
          dica: novo ? "" : '<span class="hint">Mudar aqui registra um ajuste no histórico.</span>' })
      + campoLocal + campoCategoria(true);
    detalhes = campoMinimo + campoObs;
    resumo = "Foto, estoque mínimo e observação";
  } else {
    // Bebida nova: quantidade e validade já formam o primeiro lote; "Outra validade" abre mais linhas.
    principal = campoNome
      + (novo ? campoQuantidade({ id: "f-qtd", rotulo: "Quantidade", nome: "lote-quantidade", valor: "", unidade })
          + `<div class="field"><label for="f-val">Validade</label><input class="input" type="date" id="f-val" name="lote-validade" /></div>
             <div class="span-2 lotes-extra"><div class="lotes" id="lotes"></div><button class="btn btn-ghost btn-sm" type="button" data-add-lote>${ic("plus")}Outra validade</button></div>` : "")
      + campoLocal + campoCategoria(false);
    detalhes = `<div class="field"><label for="f-marca">Marca</label><input class="input" id="f-marca" name="marca" value="${esc(v.marca || "")}" /></div>
      <div class="field"><label for="f-apres">Apresentação</label><input class="input" id="f-apres" name="apresentacao" value="${esc(v.apresentacao || "")}" placeholder="Garrafa 500 ml" /></div>
      ${novo ? "" : `<div class="field"><label for="f-unidade">Unidade</label><input class="input" id="f-unidade" name="unidade" list="lista-unidades" value="${esc(unidade)}" />${datalistUnidades}</div>`}
      ${campoMinimo}${campoObs}`;
    resumo = `Foto, marca, apresentação${novo ? "" : ", unidade"}, estoque mínimo e observação`;
  }
  const corpo = `
    <form id="form-item" class="stack" novalidate>
      <div class="form-grid">${principal}</div>
      ${maisDetalhes(resumo, `${campoFoto(it?.foto)}<div class="form-grid">${detalhes}</div>`, !novo)}
    </form>`;
  const dlg = abrir({
    tipo: "sheet", eyebrow: m.titulo, titulo: novo ? `Cadastrar ${m.singular}` : `Editar ${m.singular}`, corpo,
    rodape: `${botaoOutro(novo)}<button class="btn btn-secondary" type="button" data-fechar>Cancelar</button><button class="btn btn-primary" type="submit" form="form-item" id="btn-salvar-item">${ic("check")}${novo ? "Cadastrar" : "Salvar alterações"}</button>`
  });
  const formEl = dlg.el.querySelector("#form-item");
  ligarNovaCategoria(dlg, modulo);
  ligarNovoLocal(dlg, modulo);
  const gravarFoto = ligarFoto(dlg);
  const querOutro = ligarOutro(dlg, formEl);
  const lotes = dlg.el.querySelector("#lotes");
  dlg.el.querySelector("[data-add-lote]")?.addEventListener("click", () => { lotes.insertAdjacentHTML("beforeend", loteExtra()); icones(); lotes.lastElementChild.querySelector("input").focus(); });
  lotes?.addEventListener("click", e => { if (e.target.closest("[data-rem-lote]")) e.target.closest(".lote-linha").remove(); });
  formEl.addEventListener("submit", e => {
    e.preventDefault();
    const form = e.currentTarget, dados = dadosForm(form), outro = querOutro();
    if (bebida && novo) {
      const vs = form.querySelectorAll("[name=lote-validade]"), qs = form.querySelectorAll("[name=lote-quantidade]");
      dados.lotes = [...qs].map((q, i) => ({ validade: vs[i].value, quantidade: numero(q.value) })).filter(l => l.quantidade > 0);
    }
    ocupado(dlg.el.querySelector(outro ? "#btn-outro" : "#btn-salvar-item"), async () => {
      try {
        const id = await salvarItem(modulo, it?.id || null, dados);
        await gravarFoto(modulo, id);
        dlg.fechar(); toast(novo ? `${m.singular[0].toUpperCase() + m.singular.slice(1)} cadastrad${modulo === "bebidas" ? "a" : "o"}.` : "Alterações salvas.");
        if (outro) formItem(modulo, null, { localizacao: dados.localizacao, categoria: dados.categoria });
      }
      catch (err) { erro(err, "Não foi possível salvar o item."); }
    });
  });
  setTimeout(() => dlg.el.querySelector("#f-nome").focus(), 50);
  return dlg;
}

// Bem patrimonial: à vista só tombamento, descrição, local e categoria.
export function formBem(bem = null, { material = null, preset = {} } = {}) {
  const novo = !bem, v = bem || (material ? { descricao: material.nome, localizacao: material.localizacao, observacao: material.observacao } : preset);
  const detalhes = `
    <div class="field"><label for="b-marca">Marca</label><input class="input" id="b-marca" name="marca" value="${esc(v.marca || "")}" /></div>
    <div class="field"><label for="b-modelo">Modelo</label><input class="input" id="b-modelo" name="modelo" value="${esc(v.modelo || "")}" /></div>
    <div class="field"><label for="b-serie">Nº de série</label><input class="input mono" id="b-serie" name="numeroSerie" value="${esc(v.numeroSerie || "")}" /></div>
    <div class="field"><label for="b-data">Data de aquisição</label><input class="input" type="date" id="b-data" name="dataAquisicao" value="${esc(v.dataAquisicao || "")}" /></div>
    <div class="field"><label for="b-resp">Responsável</label><input class="input" id="b-resp" name="responsavel" value="${esc(v.responsavel || "")}" placeholder="Quem responde pelo bem" /></div>
    <div class="field"><label for="b-valor">Valor (R$)</label><input class="input mono" id="b-valor" name="valor" inputmode="decimal" value="${esc(v.valor ?? "")}" /></div>
    <div class="field"><label>Estado de conservação</label><select class="select" name="estado">${opcoes(ESTADOS, v.estado || "Bom")}</select></div>
    <div class="field"><label>Situação</label><select class="select" name="situacao" ${novo ? "" : "disabled"}>${opcoes(novo ? ["Em uso", "Em depósito"] : SITUACOES, v.situacao || "Em uso")}</select>${novo ? "" : '<span class="hint">Muda pelas ações do bem (empréstimo, manutenção, baixa).</span>'}</div>
    <div class="field span-2"><label for="b-obs">Observação</label><textarea class="textarea" id="b-obs" name="observacao">${esc(v.observacao || "")}</textarea></div>`;
  const corpo = `
    <form id="form-bem" class="stack" novalidate>
      ${material ? `<div class="aviso info">${ic("info")}<span>Uma unidade de <b>${esc(material.nome)}</b> sai de Materiais e vira um bem com tombamento próprio.</span></div>` : ""}
      <div class="form-grid">
        <div class="field"><label class="req" for="b-tomb">Tombamento</label><input class="input mono" id="b-tomb" name="tombamento" value="${esc(v.tombamento || "")}" ${novo ? "" : "readonly"} placeholder="Nº da plaqueta" required />${novo ? '<span class="hint">Não pode repetir nem mudar depois.</span>' : ""}</div>
        <div class="field"><label class="req">Local</label>${selLocal("patrimonio", v.localizacao)}</div>
        <div class="field span-2"><label class="req" for="b-desc">Descrição</label><input class="input" id="b-desc" name="descricao" value="${esc(v.descricao || "")}" placeholder="Ex.: Cadeira estofada de espaldar alto" required /></div>
        <div class="field span-2"><label for="f-categoria">Categoria</label>${selCategoria("patrimonio", v.categoria)}</div>
      </div>
      ${maisDetalhes("Foto, marca, modelo, nº de série, responsável, valor, estado e observação", `${campoFoto(bem?.foto)}<div class="form-grid">${detalhes}</div>`, !novo)}
    </form>`;
  const dlg = abrir({
    tipo: "sheet", eyebrow: "Patrimônio", titulo: novo ? "Cadastrar bem" : `Editar bem ${bem.tombamento}`, corpo,
    rodape: `${botaoOutro(novo && !material)}<button class="btn btn-secondary" type="button" data-fechar>Cancelar</button><button class="btn btn-primary" type="submit" form="form-bem" id="btn-salvar-bem">${ic("check")}${novo ? "Cadastrar bem" : "Salvar alterações"}</button>`
  });
  const formEl = dlg.el.querySelector("#form-bem");
  ligarNovaCategoria(dlg, "patrimonio");
  ligarNovoLocal(dlg, "patrimonio");
  const gravarFoto = ligarFoto(dlg);
  const querOutro = ligarOutro(dlg, formEl);
  formEl.addEventListener("submit", e => {
    e.preventDefault();
    const dados = dadosForm(e.currentTarget), outro = querOutro();
    if (!novo) dados.situacao = bem.situacao;
    ocupado(dlg.el.querySelector(outro ? "#btn-outro" : "#btn-salvar-bem"), async () => {
      try {
        const id = novo ? await criarBem(dados, material?.id) : (await editarBem(bem.id, dados), bem.id);
        await gravarFoto("patrimonio", id);
        dlg.fechar(); toast(novo ? `Bem ${dados.tombamento} cadastrado.` : "Alterações salvas.");
        if (outro) formBem(null, { preset: { localizacao: dados.localizacao, categoria: dados.categoria } });
      } catch (err) { erro(err, "Não foi possível salvar o bem."); }
    });
  });
  setTimeout(() => dlg.el.querySelector(novo ? "#b-tomb" : "#b-desc").focus(), 50);
  return dlg;
}

// Empréstimo
export function formEmprestimo(preset = {}) {
  let modulo = preset.modulo === "patrimonio" ? "patrimonio" : "materiais";
  const amanha = isoDia(new Date(Date.now() + 86400000));
  const opcoesItens = () => modulo === "patrimonio"
    ? itens("patrimonio").filter(b => !["Emprestado", "Em manutenção", "Baixado"].includes(b.situacao)).sort((a, b) => a.descricao.localeCompare(b.descricao, "pt-BR")).map(b => [b.id, `${b.tombamento} — ${b.descricao}`])
    : itens("materiais").filter(i => numero(i.quantidade) > 0).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map(i => [i.id, `${i.nome} — ${i.localizacao} (${numero(i.quantidade)} ${i.unidade || "un"})`]);
  const corpo = `
    <form id="form-emp" novalidate>
      <div class="form-section">
        <div class="chips" role="tablist"><button type="button" class="chip ${modulo === "materiais" ? "ativo" : ""}" data-mod="materiais">${ic("package")}Material</button><button type="button" class="chip ${modulo === "patrimonio" ? "ativo" : ""}" data-mod="patrimonio">${ic("landmark")}Bem patrimonial</button></div>
        <div class="form-grid">
          <div class="field span-2"><label class="req">Item</label><select class="select" name="itemId" id="e-item" required></select></div>
          <div class="field" id="e-qtd-campo"><label class="req" for="e-qtd">Quantidade</label><input class="input mono" type="number" min="1" step="1" id="e-qtd" name="quantidade" value="1" /></div>
          <div class="field"><label class="req" for="e-prev">Previsão de devolução</label><input class="input" type="date" id="e-prev" name="previsaoDevolucao" value="${amanha}" required /></div>
        </div>
      </div>
      <div class="form-section">
        <div class="form-section-title">Quem leva</div>
        <div class="form-grid">
          <div class="field span-2"><label class="req" for="e-resp">Responsável pela retirada</label><input class="input" id="e-resp" name="responsavel" maxlength="160" placeholder="Nome completo" required /></div>
          <div class="field"><label class="req" for="e-setor">Setor</label><input class="input" id="e-setor" name="setor" maxlength="120" placeholder="Ex.: Salão Nobre" required /></div>
          <div class="field"><label for="e-contato">Contato</label><input class="input" id="e-contato" name="contato" maxlength="160" placeholder="Telefone ou e-mail" /></div>
          <div class="field span-2"><label for="e-fin">Finalidade</label><textarea class="textarea" id="e-fin" name="finalidade" maxlength="500" placeholder="Ex.: Solenidade de posse no Salão Nobre"></textarea></div>
        </div>
      </div>
    </form>`;
  const dlg = abrir({
    tipo: "sheet", eyebrow: "Empréstimos", titulo: "Registrar empréstimo", corpo,
    rodape: `<button class="btn btn-secondary" type="button" data-fechar>Cancelar</button><button class="btn btn-primary" type="submit" form="form-emp" id="btn-salvar-emp">${ic("check")}Registrar saída</button>`
  });
  const sel = dlg.el.querySelector("#e-item");
  const preencher = () => {
    const lista = opcoesItens();
    sel.innerHTML = opcoes(lista, preset.itemId, lista.length ? "Escolha o item" : "Nenhum item disponível");
    dlg.el.querySelector("#e-qtd-campo").classList.toggle("hidden", modulo === "patrimonio");
    dlg.el.querySelectorAll("[data-mod]").forEach(b => b.classList.toggle("ativo", b.dataset.mod === modulo));
  };
  preencher();
  dlg.el.querySelectorAll("[data-mod]").forEach(b => b.addEventListener("click", () => { modulo = b.dataset.mod; preset.itemId = null; preencher(); }));
  dlg.el.querySelector("#form-emp").addEventListener("submit", e => {
    e.preventDefault();
    const dados = { ...dadosForm(e.currentTarget), modulo };
    if (!dados.previsaoDevolucao) return toast("Informe a previsão de devolução.", "aviso");
    ocupado(dlg.el.querySelector("#btn-salvar-emp"), async () => {
      try { await criarEmprestimo(dados); dlg.fechar(); toast("Empréstimo registrado."); }
      catch (err) { erro(err, "Não foi possível registrar o empréstimo."); }
    });
  });
  return dlg;
}

// Categoria
export function formCategoria(modulo, cat = null, aoSalvar) {
  let cor = cat?.cor || CORES[0];
  const corpo = `
    <form id="form-cat" class="stack" novalidate>
      <div class="field"><label class="req" for="c-nome">Nome</label><input class="input" id="c-nome" name="nome" maxlength="60" value="${esc(cat?.nome || "")}" required /></div>
      <div class="field"><label for="c-desc">Descrição</label><textarea class="textarea" id="c-desc" name="descricao" maxlength="240" placeholder="Que tipo de item entra aqui?">${esc(cat?.descricao || "")}</textarea></div>
      <div class="field"><span class="label">Cor</span><div class="row" id="c-cores">${CORES.map(c => `<button type="button" class="qty-btn" data-cor="${c}" aria-label="Cor ${c}" style="background:${c};border-color:${c === cor ? "var(--ink)" : "transparent"};box-shadow:${c === cor ? "0 0 0 2px var(--surface) inset" : "none"}"></button>`).join("")}</div></div>
      ${cat?.id ? '<p class="hint muted small">Mudar o nome atualiza todos os itens dessa categoria.</p>' : ""}
    </form>`;
  const dlg = abrir({
    classe: "sm", eyebrow: MODULOS[modulo].titulo, titulo: cat?.id ? "Editar categoria" : "Nova categoria", corpo,
    rodape: `<button class="btn btn-secondary" type="button" data-fechar>Cancelar</button><button class="btn btn-primary" type="submit" form="form-cat" id="btn-salvar-cat">Salvar categoria</button>`
  });
  dlg.el.querySelector("#c-cores").addEventListener("click", e => {
    const b = e.target.closest("[data-cor]"); if (!b) return;
    cor = b.dataset.cor;
    dlg.el.querySelectorAll("[data-cor]").forEach(x => { const sel = x.dataset.cor === cor; x.style.borderColor = sel ? "var(--ink)" : "transparent"; x.style.boxShadow = sel ? "0 0 0 2px var(--surface) inset" : "none"; });
  });
  dlg.el.querySelector("#form-cat").addEventListener("submit", e => {
    e.preventDefault();
    const dados = { ...dadosForm(e.currentTarget), cor };
    ocupado(dlg.el.querySelector("#btn-salvar-cat"), async () => {
      try { await salvarCategoria(modulo, cat?.id || null, dados); dlg.fechar(); toast("Categoria salva."); aoSalvar?.(dados.nome); }
      catch (err) { erro(err, "Não foi possível salvar a categoria."); }
    });
  });
  setTimeout(() => dlg.el.querySelector("#c-nome").focus(), 50);
  return dlg;
}

// Evento
export function formEvento(ev = null, aoSalvar) {
  const corpo = `
    <form id="form-evento" class="stack" novalidate>
      <div class="field"><label class="req" for="ev-nome">Nome do evento</label><input class="input" id="ev-nome" name="nome" maxlength="120" value="${esc(ev?.nome || "")}" placeholder="Ex.: Posse da nova Mesa Diretora" required /></div>
      <div class="form-grid">
        <div class="field"><label class="req" for="ev-data">Data</label><input class="input" type="date" id="ev-data" name="data" value="${esc(ev?.data || isoDia())}" required /></div>
        <div class="field"><label for="ev-local">Onde acontece</label><input class="input" id="ev-local" name="local" maxlength="120" value="${esc(ev?.local || "")}" placeholder="Ex.: Salão Nobre" /></div>
        <div class="field span-2"><label for="ev-resp">Responsável pelos itens</label><input class="input" id="ev-resp" name="responsavel" maxlength="120" value="${esc(ev?.responsavel || "")}" placeholder="Quem leva e devolve" /></div>
        <div class="field span-2"><label for="ev-obs">Observação</label><textarea class="textarea" id="ev-obs" name="observacao">${esc(ev?.observacao || "")}</textarea></div>
      </div>
    </form>`;
  const dlg = abrir({
    eyebrow: "Eventos", titulo: ev ? "Editar evento" : "Novo evento", corpo,
    rodape: `<button class="btn btn-secondary" type="button" data-fechar>Cancelar</button><button class="btn btn-primary" type="submit" form="form-evento" id="btn-salvar-evento">${ic("check")}${ev ? "Salvar" : "Criar evento"}</button>`
  });
  dlg.el.querySelector("#form-evento").addEventListener("submit", e => {
    e.preventDefault();
    ocupado(dlg.el.querySelector("#btn-salvar-evento"), async () => {
      try { const id = await salvarEvento(ev?.id || null, dadosForm(e.currentTarget)); dlg.fechar(); toast(ev ? "Evento atualizado." : "Evento criado."); aoSalvar?.(id); }
      catch (err) { erro(err, "Não foi possível salvar o evento."); }
    });
  });
  setTimeout(() => dlg.el.querySelector("#ev-nome").focus(), 50);
  return dlg;
}

// Local (de um estoque). Na edição, dá para passar o local para outro estoque.
export function formLocal(modulo, local = null, aoSalvar) {
  const m = MODULOS[modulo];
  const corpo = `
    <form id="form-local" class="stack" novalidate>
      <div class="field"><label class="req" for="l-nome">Nome</label><input class="input" id="l-nome" name="nome" maxlength="60" value="${esc(local?.nome || "")}" placeholder="Ex.: Armário 15" required /></div>
      <div class="field"><label for="l-desc">Descrição</label><input class="input" id="l-desc" name="descricao" maxlength="160" value="${esc(local?.descricao || "")}" placeholder="Ex.: Corredor do Salão Nobre" /></div>
      ${local?.id ? `<div class="field"><label for="l-mod">Estoque</label><select class="select" id="l-mod" name="modulo">${opcoes(Object.values(MODULOS).map(x => [x.id, x.titulo]), modulo)}</select><span class="hint">O local aparece só nos cadastros desse estoque.</span></div>` : ""}
      ${local?.nome ? `<p class="hint muted small">Mudar o nome atualiza os itens de ${esc(m.titulo)} guardados aqui.</p>` : ""}
    </form>`;
  const dlg = abrir({
    classe: "sm", eyebrow: `Locais · ${m.titulo}`, titulo: local?.id ? "Editar local" : local?.nome ? "Cadastrar local" : "Novo local", corpo,
    rodape: `<button class="btn btn-secondary" type="button" data-fechar>Cancelar</button><button class="btn btn-primary" type="submit" form="form-local" id="btn-salvar-local">Salvar local</button>`
  });
  dlg.el.querySelector("#form-local").addEventListener("submit", e => {
    e.preventDefault();
    const dados = dadosForm(e.currentTarget);
    ocupado(dlg.el.querySelector("#btn-salvar-local"), async () => {
      try { await salvarLocal(modulo, local?.id || null, dados, local?.nome); dlg.fechar(); toast("Local salvo."); aoSalvar?.({ nome: dados.nome, modulo: dados.modulo || modulo }); }
      catch (err) { erro(err, "Não foi possível salvar o local."); }
    });
  });
  setTimeout(() => dlg.el.querySelector("#l-nome").focus(), 50);
  return dlg;
}
