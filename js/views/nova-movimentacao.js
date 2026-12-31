// Painel "Nova movimentação": entrada, saída, transferência ou ajuste, com vários itens de uma vez.
import { MODULOS, MODULOS_ESTOQUE, MOTIVOS, lotesOrdenados } from "../modulos.js";
import { state, itens, item, locais, disponivel } from "../store.js";
import { esc, numero, norm, fmtNum, fmtData, plural, novoId } from "../util.js";
import { abrir, ic, icones, opcoes, ocupado, toast, erro } from "../ui.js";
import { registrarMovimentacao } from "../ops.js";
import { imprimirGuia } from "./guia.js";

const TIPOS = [
  ["entrada", "Entrada", "arrow-down-left", "Chegada de itens: compra, doação, retorno de evento."],
  ["saida", "Saída", "arrow-up-right", "Itens que saem do acervo: uso em evento, consumo, perda."],
  ["transferencia", "Transferência", "arrow-right-left", "Mudança de local, por exemplo de um armário para outro."],
  ["ajuste", "Ajuste", "sliders-horizontal", "Corrige o saldo pela contagem física (inventário)."]
];
const MOTIVO_PADRAO = { entrada: "Compra", saida: "Uso em evento", transferencia: "Reorganização do acervo", ajuste: "Inventário" };
const ROTULO_PESSOA = { entrada: "Entregue por", saida: "Recebido por", transferencia: "Responsável", ajuste: "Conferido por" };
const BOTAO = { entrada: "Registrar entrada", saida: "Registrar saída", transferencia: "Registrar transferência", ajuste: "Registrar ajuste" };

export function abrirMovimentacao(preset = {}) {
  const st = {
    tipo: preset.tipo || "saida",
    destino: preset.destino || "",
    eventoId: preset.eventoId || "",
    motivo: "", evento: "", documento: "", responsavel: "", observacao: "",
    linhas: (preset.linhas || []).map(l => novaLinha(l.modulo, l.itemId, l)).filter(Boolean)
  };
  st.motivo = MOTIVO_PADRAO[st.tipo];
  const eventos = [...new Set([...state.eventos, ...state.guias, ...state.movRecentes].map(x => x.nome && x.data ? x.nome : x.evento).filter(Boolean))].slice(0, 40);
  const evPreset = st.eventoId && state.eventos.find(e => e.id === st.eventoId);

  const dlg = abrir({
    tipo: "sheet", classe: "lg", eyebrow: evPreset ? `Evento · ${evPreset.nome}` : "Operações", titulo: evPreset ? "Separar itens para o evento" : "Nova movimentação",
    corpo: `
      <div class="stack" style="gap:24px">
        <section><div class="passo"><b>1</b>O que vai acontecer</div><div class="seg" id="mv-tipos">${TIPOS.map(([v, r, i]) => `<button type="button" data-tipo="${v}">${ic(i)}${r}</button>`).join("")}</div><p class="muted small" id="mv-tipo-hint" style="margin-top:8px"></p></section>
        <section>
          <div class="passo"><b>2</b>Itens</div>
          <div class="field hidden" id="mv-destino-campo" style="margin-bottom:12px"><label class="req" for="mv-destino">Levar para</label><select class="select" id="mv-destino"></select></div>
          <div class="busca-itens"><label class="input-icon"><span class="sr-only">Buscar item</span>${ic("search")}<input class="input" id="mv-busca" placeholder="Buscar item para adicionar (nome, categoria ou local)" autocomplete="off" /></label><div class="busca-res hidden" id="mv-res" role="listbox"></div></div>
          <div class="linhas" id="mv-linhas" style="margin-top:12px"></div>
        </section>
        <section>
          <div class="passo"><b>3</b>Detalhes</div>
          <div class="form-grid">
            <div class="field"><label class="req" for="mv-motivo">Motivo</label><select class="select" id="mv-motivo"></select></div>
            <div class="field" id="mv-evento-campo"></div>
            <div class="field"><label for="mv-pessoa" id="mv-pessoa-rotulo">Recebido por</label><input class="input" id="mv-pessoa" placeholder="Nome" /></div>
            <div class="field"><label for="mv-doc">Nº do documento</label><input class="input mono" id="mv-doc" placeholder="SEI, requisição, nota…" /></div>
            <div class="field span-2"><label for="mv-obs">Observação</label><textarea class="textarea" id="mv-obs"></textarea></div>
          </div>
        </section>
      </div>`,
    rodape: `<div class="resumo-mov esq" id="mv-resumo"></div><button class="btn btn-secondary" type="button" data-fechar>Cancelar</button><button class="btn btn-primary" type="button" id="mv-ok"></button>`
  });
  const $ = s => dlg.el.querySelector(s);

  function novaLinha(modulo, itemId, extra = {}) {
    const it = item(modulo, itemId); if (!it) return null;
    const lotes = lotesOrdenados(it);
    return { chave: novoId(), modulo, itemId, quantidade: extra.quantidade ?? 1, loteId: extra.loteId || "", validade: "", contagem: extra.contagem ?? (MODULOS[modulo].perecivel && lotes[0] ? numero(lotes[0].quantidade) : numero(it.quantidade)) };
  }

  // Passo 1
  function renderTipo() {
    dlg.el.querySelectorAll("[data-tipo]").forEach(b => b.classList.toggle("ativo", b.dataset.tipo === st.tipo));
    $("#mv-tipo-hint").textContent = TIPOS.find(t => t[0] === st.tipo)[3];
    $("#mv-destino-campo").classList.toggle("hidden", st.tipo !== "transferencia");
    $("#mv-motivo").innerHTML = opcoes(MOTIVOS[st.tipo], st.motivo);
    $("#mv-pessoa-rotulo").textContent = ROTULO_PESSOA[st.tipo];
    $("#mv-ok").innerHTML = `${ic("check")}${BOTAO[st.tipo]}`;
    renderEvento();
    renderLinhas();
  }
  // Na saída, dá para ligar a um evento cadastrado (aparece depois na conferência do retorno).
  function renderEvento() {
    const abertos = state.eventos.filter(e => ["planejado", "em_andamento"].includes(e.status)).sort((a, b) => String(a.data).localeCompare(String(b.data)));
    if (st.tipo !== "saida") st.eventoId = "";
    const ligado = st.eventoId && abertos.find(e => e.id === st.eventoId);
    $("#mv-evento-campo").innerHTML = st.tipo === "saida" && abertos.length
      ? `<label for="mv-evento-id">Evento</label><select class="select" id="mv-evento-id">${opcoes([["", "Sem evento cadastrado"], ...abertos.map(e => [e.id, `${e.nome} · ${fmtData(e.data)}`])], st.eventoId)}</select>${ligado ? '<span class="hint ok">Os itens ficam ligados ao evento para a conferência na volta.</span>' : `<input class="input" id="mv-evento" list="mv-eventos" placeholder="Ou digite o nome do evento" value="${esc(st.evento)}" style="margin-top:6px" />`}`
      : `<label for="mv-evento">Evento</label><input class="input" id="mv-evento" list="mv-eventos" placeholder="Ex.: Posse da nova Mesa Diretora" value="${esc(st.evento)}" />`;
    $("#mv-evento-campo").insertAdjacentHTML("beforeend", `<datalist id="mv-eventos">${eventos.map(e => `<option value="${esc(e)}">`).join("")}</datalist>`);
    $("#mv-evento-id")?.addEventListener("change", e => { st.eventoId = e.target.value; if (st.eventoId) st.motivo = "Uso em evento", $("#mv-motivo").value = "Uso em evento"; renderEvento(); });
    $("#mv-evento")?.addEventListener("input", e => { st.evento = e.target.value; });
  }
  $("#mv-tipos").addEventListener("click", e => {
    const b = e.target.closest("[data-tipo]"); if (!b || b.dataset.tipo === st.tipo) return;
    st.tipo = b.dataset.tipo; st.motivo = MOTIVO_PADRAO[st.tipo];
    st.linhas.forEach(l => { const it = item(l.modulo, l.itemId); if (st.tipo === "ajuste" && it) { const lote = (it.lotes || []).find(x => x.id === l.loteId) || lotesOrdenados(it)[0]; l.loteId = MODULOS[l.modulo].perecivel ? lote?.id || "" : ""; l.contagem = MODULOS[l.modulo].perecivel ? numero(lote?.quantidade) : numero(it.quantidade); } });
    renderTipo();
  });
  $("#mv-destino").addEventListener("change", e => { st.destino = e.target.value; renderLinhas(); });
  $("#mv-motivo").addEventListener("change", e => { st.motivo = e.target.value; });

  // Passo 2: busca
  let resultados = [], ativo = 0;
  function buscar() {
    const termo = norm($("#mv-busca").value);
    const res = $("#mv-res");
    if (!termo) { res.classList.add("hidden"); resultados = []; return; }
    resultados = MODULOS_ESTOQUE.filter(disponivel).flatMap(mod => itens(mod).map(i => ({ mod, i })))
      .filter(({ i }) => [i.nome, i.categoria, i.localizacao, i.marca].some(v => norm(v).includes(termo)))
      .filter(({ i }) => st.tipo === "entrada" || st.tipo === "ajuste" || numero(i.quantidade) > 0)
      .sort((a, b) => (norm(a.i.nome).startsWith(termo) ? 0 : 1) - (norm(b.i.nome).startsWith(termo) ? 0 : 1) || a.i.nome.localeCompare(b.i.nome, "pt-BR"))
      .slice(0, 30);
    ativo = 0;
    res.innerHTML = resultados.length ? resultados.map(({ mod, i }, k) => `<button type="button" role="option" data-res="${k}" class="${k === 0 ? "ativo" : ""}"><span class="truncate">${esc(i.nome)}</span><span class="meta mono">${fmtNum(i.quantidade)} ${esc(i.unidade || "un")}</span><span class="meta">${esc(MODULOS[mod].titulo)} · ${esc(i.localizacao || "sem local")}${i.apresentacao ? ` · ${esc(i.apresentacao)}` : ""}</span></button>`).join("")
      : `<div class="cmd-vazio">Nenhum item encontrado${st.tipo === "saida" || st.tipo === "transferencia" ? " com saldo" : ""}.</div>`;
    res.classList.remove("hidden");
  }
  function adicionar(k) {
    const r = resultados[k]; if (!r) return;
    const existente = st.linhas.find(l => l.modulo === r.mod && l.itemId === r.i.id);
    if (!existente) st.linhas.push(novaLinha(r.mod, r.i.id, { quantidade: st.tipo === "transferencia" ? numero(r.i.quantidade) : 1 }));
    $("#mv-busca").value = ""; $("#mv-res").classList.add("hidden");
    renderLinhas();
    const alvo = existente || st.linhas[st.linhas.length - 1];
    const campo = dlg.el.querySelector(`[data-k="${alvo.chave}"][data-campo="${st.tipo === "ajuste" ? "contagem" : "quantidade"}"]`);
    campo?.focus(); campo?.select();
  }
  $("#mv-busca").addEventListener("input", buscar);
  $("#mv-busca").addEventListener("keydown", e => {
    const botoes = dlg.el.querySelectorAll("[data-res]");
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); ativo = (ativo + (e.key === "ArrowDown" ? 1 : -1) + botoes.length) % Math.max(1, botoes.length); botoes.forEach((b, i) => b.classList.toggle("ativo", i === ativo)); botoes[ativo]?.scrollIntoView({ block: "nearest" }); }
    if (e.key === "Enter") { e.preventDefault(); adicionar(ativo); }
    if (e.key === "Escape" && !$("#mv-res").classList.contains("hidden")) { e.preventDefault(); e.stopPropagation(); $("#mv-res").classList.add("hidden"); }
  });
  $("#mv-res").addEventListener("mousedown", e => { const b = e.target.closest("[data-res]"); if (b) { e.preventDefault(); adicionar(Number(b.dataset.res)); } });
  $("#mv-busca").addEventListener("blur", () => setTimeout(() => $("#mv-res")?.classList.add("hidden"), 150));

  // Passo 2: linhas
  function aviso(l, it) {
    const m = MODULOS[l.modulo], q = numero(l.quantidade);
    if (st.tipo === "ajuste") {
      const atual = m.perecivel ? numero((it.lotes || []).find(x => x.id === l.loteId)?.quantidade) : numero(it.quantidade);
      const d = numero(l.contagem) - atual;
      return d === 0 ? `<span class="hint">Igual ao saldo (${fmtNum(atual)}). Nada muda.</span>` : `<span class="hint ${d > 0 ? "ok" : "erro"}">Saldo ${fmtNum(atual)} → ${fmtNum(l.contagem)} (${d > 0 ? "+" : ""}${fmtNum(d)})</span>`;
    }
    if (st.tipo === "entrada") return `<span class="hint">Saldo depois: ${fmtNum(numero(it.quantidade) + q)} ${esc(it.unidade || "un")}</span>`;
    const disp = m.perecivel && l.loteId ? numero((it.lotes || []).find(x => x.id === l.loteId)?.quantidade) : numero(it.quantidade);
    if (q > disp) return `<span class="hint erro">Só há ${fmtNum(disp)} ${esc(it.unidade || "un")} disponíveis.</span>`;
    if (st.tipo === "transferencia" && st.destino && norm(st.destino) === norm(it.localizacao)) return `<span class="hint erro">Já está em ${esc(st.destino)}.</span>`;
    return `<span class="hint">Fica ${fmtNum(disp - q)} ${esc(it.unidade || "un")} em ${esc(it.localizacao || "—")}</span>`;
  }
  // Destino da transferência: só os locais do estoque dos itens escolhidos.
  function renderDestino() {
    const mods = [...new Set(st.linhas.map(l => l.modulo))];
    const nomes = locais(mods.length ? mods : MODULOS_ESTOQUE).map(l => l.nome);
    if (st.destino && !nomes.some(n => norm(n) === norm(st.destino))) st.destino = "";
    $("#mv-destino").innerHTML = opcoes(nomes, st.destino, "Escolha o local de destino");
  }
  function renderLinhas() {
    renderDestino();
    const cont = $("#mv-linhas");
    if (!st.linhas.length) { cont.innerHTML = `<div class="empty" style="padding:24px;border:1px dashed var(--line-strong);border-radius:10px"><p>Busque e adicione os itens acima. Dá para incluir vários de uma vez.</p></div>`; return resumo(); }
    cont.innerHTML = st.linhas.map(l => {
      const it = item(l.modulo, l.itemId), m = MODULOS[l.modulo];
      if (!it) return "";
      const lotes = lotesOrdenados(it);
      const campo = st.tipo === "ajuste" ? "contagem" : "quantidade";
      let extra = "";
      if (m.perecivel) {
        if (st.tipo === "entrada") extra = `<div class="field"><label>Validade do lote</label><input class="input input-sm" type="date" data-k="${l.chave}" data-campo="validade" value="${esc(l.validade)}" /></div>`;
        else if (st.tipo === "ajuste") extra = `<div class="field"><label>Lote contado</label><select class="select input-sm" data-k="${l.chave}" data-campo="loteId">${opcoes(lotes.map(x => [x.id, `${x.validade ? fmtData(x.validade) : "Sem validade"} · ${fmtNum(x.quantidade)}`]), l.loteId, lotes.length ? undefined : "Novo lote")}</select></div>${!lotes.length ? `<div class="field"><label>Validade</label><input class="input input-sm" type="date" data-k="${l.chave}" data-campo="validade" value="${esc(l.validade)}" /></div>` : ""}`;
        else extra = `<div class="field"><label>Lote</label><select class="select input-sm" data-k="${l.chave}" data-campo="loteId">${opcoes([["", "Automático (vence antes primeiro)"], ...lotes.map(x => [x.id, `${x.validade ? fmtData(x.validade) : "Sem validade"} · ${fmtNum(x.quantidade)} ${it.unidade || "un"}`])], l.loteId)}</select></div>`;
      }
      return `<div class="linha-mov">
        <div class="grow"><div class="cell-main truncate">${esc(it.nome)}</div><div class="cell-sub">${esc(m.titulo)} · ${esc(it.localizacao || "sem local")} · saldo ${fmtNum(it.quantidade)} ${esc(it.unidade || "un")}</div><div data-aviso="${l.chave}">${aviso(l, it)}</div></div>
        <div class="field"><label class="sr-only">${campo === "contagem" ? "Contagem" : "Quantidade"}</label><input class="input mono" type="number" min="0" step="1" inputmode="numeric" data-k="${l.chave}" data-campo="${campo}" value="${esc(l[campo])}" aria-label="${campo === "contagem" ? "Contagem física" : "Quantidade"} de ${esc(it.nome)}" /><span class="hint">${campo === "contagem" ? "contagem" : esc(it.unidade || "un")}</span></div>
        <button class="btn btn-ghost btn-icon btn-sm" type="button" data-rem="${l.chave}" aria-label="Remover ${esc(it.nome)}">${ic("x")}</button>
        ${extra ? `<div class="extra">${extra}</div>` : ""}
      </div>`;
    }).join("");
    icones(); resumo();
  }
  $("#mv-linhas").addEventListener("input", e => {
    const k = e.target.dataset.k; if (!k) return;
    const l = st.linhas.find(x => x.chave === k); if (!l) return;
    l[e.target.dataset.campo] = e.target.value;
    if (e.target.tagName === "SELECT") {
      if (st.tipo === "ajuste" && e.target.dataset.campo === "loteId") { const it = item(l.modulo, l.itemId); l.contagem = numero((it.lotes || []).find(x => x.id === l.loteId)?.quantidade); }
      return renderLinhas();
    }
    const it = item(l.modulo, l.itemId), av = dlg.el.querySelector(`[data-aviso="${k}"]`);
    if (it && av) av.innerHTML = aviso(l, it);
    resumo();
  });
  $("#mv-linhas").addEventListener("click", e => { const b = e.target.closest("[data-rem]"); if (!b) return; st.linhas = st.linhas.filter(l => l.chave !== b.dataset.rem); renderLinhas(); });

  function resumo() {
    const n = st.linhas.length, total = st.linhas.reduce((s, l) => s + numero(st.tipo === "ajuste" ? 0 : l.quantidade), 0);
    $("#mv-resumo").innerHTML = n ? `<span><b>${n}</b> ${n === 1 ? "item" : "itens"}</span>${st.tipo === "ajuste" ? "" : `<span><b>${fmtNum(total)}</b> ${total === 1 ? "unidade" : "unidades"}</span>`}` : "";
  }

  // Confirmar
  $("#mv-ok").addEventListener("click", e => ocupado(e.currentTarget, async () => {
    const op = {
      tipo: st.tipo, destino: st.destino, eventoId: st.tipo === "saida" ? st.eventoId || undefined : undefined, motivo: $("#mv-motivo").value, evento: st.evento, documento: $("#mv-doc").value,
      responsavel: $("#mv-pessoa").value, observacao: $("#mv-obs").value,
      linhas: st.linhas.map(l => ({ modulo: l.modulo, itemId: l.itemId, quantidade: numero(l.quantidade), contagem: numero(l.contagem), loteId: l.loteId || undefined, validade: l.validade || "" }))
    };
    try {
      const guia = await registrarMovimentacao(op);
      dlg.fechar();
      const rotulo = { entrada: "Entrada registrada", saida: "Saída registrada", transferencia: "Transferência registrada", ajuste: "Ajuste registrado" }[st.tipo];
      toast(`${rotulo} · guia nº ${guia.numero} (${plural(guia.totalItens, "item", "itens")}).`, "sucesso", { acao: "Imprimir guia", onAcao: () => imprimirGuia(guia), duracao: 9000 });
    } catch (err) { erro(err, "Não foi possível registrar a movimentação."); }
  }, "Registrando…"));

  renderTipo();
  setTimeout(() => $("#mv-busca").focus(), 60);
  return dlg;
}
