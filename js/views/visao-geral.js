// Visão geral: indicadores, mapa dos armários, pendências, gráfico e atividade recente.
import { MODULOS, MODULOS_ESTOQUE, TODOS_MODULOS, statusItem, statusValidade, statusEmprestimo, tipoMov, STATUS_EVENTO } from "../modulos.js";
import { state, itens, locais, movimentacoes } from "../store.js";
import { esc, norm, numero, fmtNum, plural, soma, isoDia, toMillis, fmtData, dataLocal, diasAte } from "../util.js";
import { abrirEvento } from "./eventos.js";
import { formEvento } from "./formularios.js";
import { ic, icones } from "../ui.js";
import { navegar } from "../nav.js";
import { abrirDetalhe, linhaTempo } from "./detalhe.js";
import { abrirMovimentacao } from "./nova-movimentacao.js";

const COR_MODULO = { materiais: "var(--primary)", bebidas: "#7a1f3d", patrimonio: "var(--gold)" };

export function montar(el) {
  el.innerHTML = `
    <div class="page-head"><div><h1 class="page-title">Visão geral</h1><p class="page-sub">${esc(new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}</p></div>
      <div class="page-actions acoes-rapidas">
        <button class="btn btn-secondary" type="button" data-rapido="evento">${ic("calendar-plus")}Novo evento</button>
        <button class="btn btn-secondary" type="button" data-rapido="saida">${ic("arrow-up-right")}Saída</button>
        <button class="btn btn-secondary" type="button" data-rapido="entrada">${ic("arrow-down-left")}Entrada</button>
        <button class="btn btn-secondary" type="button" data-rapido="transferencia">${ic("arrow-right-left")}Transferir</button>
      </div></div>
    <div class="grid-kpi" id="v-kpis"></div>
    <div class="grid-2">
      <section class="card"><div class="card-head"><div><h2 class="card-title">Armários</h2><p class="card-sub">O que está guardado em cada local. Clique para ver os itens.</p></div><div class="legend" id="v-leg-arm"></div></div><div class="card-body"><div class="armarios" id="v-armarios"></div></div></section>
      <div class="stack">
        <section class="card"><div class="card-head"><div><h2 class="card-title">Precisa de atenção</h2><p class="card-sub" id="v-aten-sub"></p></div></div><div class="card-body" style="padding-top:6px"><div class="alert-list" id="v-atencao"></div></div></section>
        <section class="card"><div class="card-head"><div><h2 class="card-title">Próximos eventos</h2><p class="card-sub">Planejados e com itens fora</p></div><a class="btn btn-ghost btn-sm" href="#/eventos">Todos${ic("chevron-right")}</a></div><div class="card-body" style="padding-top:6px"><div class="alert-list" id="v-eventos"></div></div></section>
      </div>
    </div>
    <div class="grid-2">
      <section class="card"><div class="card-head"><div><h2 class="card-title">Entradas e saídas</h2><p class="card-sub">Unidades por dia, últimos 30 dias</p></div><div class="legend"><span><i class="sw" style="background:var(--primary)"></i>Entradas</span><span><i class="sw" style="background:var(--gold)"></i>Saídas</span></div></div>
        <div class="card-body" style="position:relative"><div id="v-grafico"></div><div class="chart-tip hidden" id="v-tip"></div><details class="small muted" style="margin-top:8px"><summary style="cursor:pointer">Ver em tabela</summary><div id="v-tabela"></div></details></div></section>
      <section class="card"><div class="card-head"><div><h2 class="card-title">Atividade recente</h2><p class="card-sub">Últimos lançamentos</p></div><a class="btn btn-ghost btn-sm" href="#/movimentacoes">Ver tudo${ic("chevron-right")}</a></div><div class="card-body" style="padding-top:4px"><div class="timeline" id="v-atividade"></div></div></section>
    </div>`;

  el.addEventListener("click", e => {
    const b = e.target.closest("[data-rapido], [data-local], [data-item], [data-ir], [data-evento]"); if (!b) return;
    if (b.dataset.rapido === "evento") return formEvento(null, id => abrirEvento(id));
    if (b.dataset.evento) return abrirEvento(b.dataset.evento);
    if (b.dataset.rapido) return abrirMovimentacao({ tipo: b.dataset.rapido });
    if (b.dataset.local) return navegar(b.dataset.mod || "materiais", { local: b.dataset.local });
    if (b.dataset.item) return abrirDetalhe(b.dataset.mod, b.dataset.item);
    if (b.dataset.ir) return navegar(b.dataset.ir, b.dataset.status ? { status: b.dataset.status } : undefined);
  });

  const render = () => { kpis(el); armarios(el); atencao(el); proximosEventos(el); grafico(el); atividade(el); icones(); };
  let t; const aoRedimensionar = () => { clearTimeout(t); t = setTimeout(() => grafico(el), 150); };
  window.addEventListener("resize", aoRedimensionar);
  render();
  return { atualizar: render, desmontar: () => window.removeEventListener("resize", aoRedimensionar) };
}

function kpis(el) {
  const k = (rota, icone, rotulo, valor, rodape) => `<a class="card kpi" href="#/${rota}"><div class="kpi-top">${esc(rotulo)}${ic(icone)}</div><div class="kpi-value">${valor}</div><div class="kpi-foot">${rodape}</div></a>`;
  const est = m => { const l = itens(m); return [fmtNum(l.length), `<b>${fmtNum(soma(l, i => i.quantidade))}</b> unidades`]; };
  const venc = m => itens(m).filter(i => ["vencido", "vencendo"].includes(statusValidade(i)?.tipo)).length;
  const bens = itens("patrimonio").filter(b => b.situacao !== "Baixado");
  const ativos = state.emprestimos.filter(e => e.status !== "devolvido"), atras = ativos.filter(e => statusEmprestimo(e) === "atrasado").length;
  const [nm, um] = est("materiais"), [nb, ub] = est("bebidas");
  el.querySelector("#v-kpis").innerHTML = [
    k("materiais", "package", "Materiais", nm, `itens · ${um}`),
    k("bebidas", "wine", "Bebidas", nb, venc("bebidas") ? `<b>${venc("bebidas")}</b> vencendo em 30 dias` : `itens · ${ub}`),
    k("patrimonio", "landmark", "Patrimônio", fmtNum(bens.length), `bens · <b>${bens.filter(b => b.situacao === "Em manutenção").length}</b> em manutenção`),
    k("emprestimos", "handshake", "Empréstimos ativos", fmtNum(ativos.length), atras ? `<b style="color:var(--danger)">${atras} atrasado${atras > 1 ? "s" : ""}</b>` : "nenhum atrasado")
  ].join("");
}

// Assinatura da tela: cada armário desenhado como uma porta numerada, com a mistura do que guarda.
function armarios(el) {
  const mods = TODOS_MODULOS;
  const lista = locais().map(l => {
    const porMod = mods.map(m => [m, itens(m).filter(i => norm(i.localizacao) === norm(l.nome))]);
    const total = porMod.reduce((s, [, x]) => s + x.length, 0);
    const alertas = porMod.reduce((s, [m, x]) => s + x.filter(i => m !== "patrimonio" && (["zerado", "baixo"].includes(statusItem(i)) || ["vencido", "vencendo"].includes(statusValidade(i)?.tipo))).length, 0);
    const principal = porMod.slice().sort((a, b) => b[1].length - a[1].length)[0];
    return { ...l, porMod, total, alertas, principal: principal?.[1].length ? principal[0] : "materiais" };
  }).filter(l => l.total || l.registrado);
  const usados = mods.filter(m => lista.some(l => l.porMod.find(([x, i]) => x === m && i.length)));
  el.querySelector("#v-leg-arm").innerHTML = usados.length > 1 ? usados.map(m => `<span><i class="sw" style="background:${COR_MODULO[m]}"></i>${MODULOS[m].titulo}</span>`).join("") : "";
  el.querySelector("#v-armarios").innerHTML = lista.length ? lista.map(l => {
    const num = String(l.nome).match(/\d+/)?.[0], rot = num ? String(l.nome).replace(num, "").trim() : "";
    return `<button type="button" class="armario ${num ? "" : "sem-local"}" data-local="${esc(l.nome)}" data-mod="${l.principal}" title="${esc(l.nome)}">
      <div class="armario-num"><b>${esc(num ? num.padStart(2, "0") : l.nome)}</b><span>${esc(rot)}</span></div>
      <div class="armario-barra">${l.total ? l.porMod.filter(([, x]) => x.length).map(([m, x]) => `<span style="width:${(x.length / l.total) * 100}%;background:${COR_MODULO[m]}" title="${esc(MODULOS[m].titulo)}: ${x.length}"></span>`).join("") : ""}</div>
      <div class="armario-rodape"><span>${l.total ? plural(l.total, "item", "itens") : "vazio"}</span>${l.alertas ? `<span class="alerta">${l.alertas} ${ic("triangle-alert", 'style="width:12px;height:12px;display:inline"')}</span>` : ""}</div>
    </button>`;
  }).join("") : `<p class="muted small">Nenhum local cadastrado.</p>`;
}

function atencao(el) {
  const linhas = [];
  MODULOS_ESTOQUE.forEach(m => itens(m).forEach(i => {
    const st = statusItem(i), v = MODULOS[m].perecivel ? statusValidade(i) : null;
    if (v && (v.tipo === "vencido" || v.tipo === "vencendo")) linhas.push({ peso: v.tipo === "vencido" ? 0 : 1, html: alerta(m, i.id, "calendar-clock", i.nome, `${MODULOS[m].titulo} · ${i.localizacao || "—"} · ${fmtNum(v.quantidade)} ${i.unidade || "un"} no lote`, v.rotulo, v.classe) });
    if (st === "zerado" || st === "baixo") linhas.push({ peso: st === "zerado" ? 2 : 3, html: alerta(m, i.id, "package-x", i.nome, `${MODULOS[m].titulo} · ${i.localizacao || "—"} · mínimo ${fmtNum(i.minimo)}`, st === "zerado" ? "Zerado" : `${fmtNum(i.quantidade)} ${i.unidade || "un"}`, "badge-danger") });
  }));
  state.emprestimos.filter(e => statusEmprestimo(e) === "atrasado").forEach(e => linhas.push({ peso: 1, html: `<button type="button" class="alert-row" data-ir="emprestimos"><span class="tl-icon saida">${ic("handshake")}</span><div class="grow"><div class="cell-main truncate">${esc(e.itemNome)}</div><div class="cell-sub truncate">Com ${esc(e.responsavel)} (${esc(e.setor)}) desde ${fmtData(e.criadoEm)}</div></div><span class="badge badge-danger">Devolução em ${fmtData(e.previsaoDevolucao)}</span></button>` }));
  itens("patrimonio").filter(b => b.situacao === "Em manutenção").forEach(b => linhas.push({ peso: 4, html: alerta("patrimonio", b.id, "wrench", b.descricao, `Tombamento ${b.tombamento} · ${b.localizacao || "—"}`, "Em manutenção", "badge-warn") }));
  state.eventos.filter(ev => ev.status === "em_andamento" && (diasAte(ev.data) ?? 0) < 0).forEach(ev => linhas.push({ peso: 1, html: `<button type="button" class="alert-row" data-evento="${ev.id}"><span class="tl-icon ajuste">${ic("clipboard-check")}</span><div class="grow"><div class="cell-main truncate">${esc(ev.nome)}</div><div class="cell-sub truncate">Evento de ${fmtData(ev.data)} · ${plural((ev.itens || []).reduce((s, x) => s + numero(x.saiu), 0), "unidade fora", "unidades fora")}</div></div><span class="badge badge-warn">Conferir retorno</span></button>` }));
  linhas.sort((a, b) => a.peso - b.peso);
  el.querySelector("#v-aten-sub").textContent = linhas.length ? `${plural(linhas.length, "pendência", "pendências")}` : "Tudo em ordem";
  const semMinimo = itens("materiais").filter(i => !numero(i.minimo)).length;
  el.querySelector("#v-atencao").innerHTML = linhas.length ? linhas.slice(0, 8).map(l => l.html).join("") + (linhas.length > 8 ? `<p class="muted small" style="padding-top:10px">e mais ${linhas.length - 8}.</p>` : "")
    : `<div class="empty" style="padding:28px 8px"><div class="empty-icon">${ic("circle-check")}</div><h3>Nada pendente</h3><p>Sem itens zerados, abaixo do mínimo, vencendo ou atrasados.${semMinimo ? ` ${plural(semMinimo, "material ainda não tem", "materiais ainda não têm")} estoque mínimo definido.` : ""}</p>${semMinimo ? `<button class="btn btn-secondary btn-sm" type="button" data-ir="materiais">Definir mínimos</button>` : ""}</div>`;
}
function proximosEventos(el) {
  const lista = state.eventos.filter(ev => ["planejado", "em_andamento"].includes(ev.status)).sort((a, b) => String(a.data).localeCompare(String(b.data))).slice(0, 4);
  el.querySelector("#v-eventos").innerHTML = lista.length ? lista.map(ev => {
    const [rot, cls] = STATUS_EVENTO[ev.status], d = dataLocal(ev.data);
    return `<button type="button" class="alert-row" data-evento="${ev.id}"><div class="ev-data sm"><b>${d ? String(d.getDate()).padStart(2, "0") : "—"}</b><span>${d ? d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "") : ""}</span></div><div class="grow"><div class="cell-main truncate">${esc(ev.nome)}</div><div class="cell-sub truncate">${esc(ev.local || "Local a definir")}</div></div><span class="badge ${cls}">${rot}</span></button>`;
  }).join("") : `<p class="muted small" style="padding:6px 0 4px">Nenhum evento planejado. <button type="button" class="item-link" data-rapido="evento" style="color:var(--primary)">Criar evento</button></p>`;
}

const alerta = (m, id, icone, nome, meta, badge, cls) => `<button type="button" class="alert-row" data-item="${id}" data-mod="${m}"><span class="tl-icon ${cls === "badge-warn" ? "ajuste" : "saida"}">${ic(icone)}</span><div class="grow"><div class="cell-main truncate">${esc(nome)}</div><div class="cell-sub truncate">${esc(meta)}</div></div><span class="badge ${cls}">${esc(badge)}</span></button>`;

// Barras espelhadas: entradas acima da linha de base, saídas abaixo.
function grafico(el) {
  const dias = [...Array(30)].map((_, i) => isoDia(new Date(Date.now() - (29 - i) * 86400000)));
  const dados = new Map(dias.map(d => [d, { ent: 0, sai: 0 }]));
  const limite = toMillis(new Date(Date.now() - 30 * 86400000));
  movimentacoes().forEach(m => {
    if (!m.criadoEm || toMillis(m.criadoEm) < limite) return;
    const d = dados.get(isoDia(m.criadoEm)); if (!d) return;
    const t = tipoMov(m), v = numero(m.variacao);
    if (["entrada", "devolucao"].includes(t) && v > 0) d.ent += v;
    if (["saida", "emprestimo"].includes(t) && v < 0) d.sai += -v;
  });
  const W = Math.max(320, Math.round(el.querySelector("#v-grafico").clientWidth || 600)), H = 190, top = 10, base = 96, bottom = 168, max = Math.max(1, ...[...dados.values()].flatMap(d => [d.ent, d.sai]));
  const esc1 = v => (v / max) * (base - top), esc2 = v => (v / max) * (bottom - base);
  const passo = W / 30, larg = Math.max(4, passo - 6);
  const arred = (x, y, w, h, cima) => { if (h <= 0) return ""; const r = Math.min(4, h, w / 2); return cima
    ? `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`
    : `M${x},${y}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + w - r}Q${x + w},${y + h} ${x + w},${y + h - r}V${y}Z`; };
  let barras = "", alvos = "", rotulos = "";
  dias.forEach((d, i) => {
    const v = dados.get(d), x = i * passo + (passo - larg) / 2;
    const he = esc1(v.ent), hs = esc2(v.sai);
    barras += `<path class="barra-entrada" d="${arred(x, base - 1 - he, larg, he, true)}" style="fill:var(--primary)"/><path d="${arred(x, base + 1, larg, hs, false)}" style="fill:var(--gold)"/>`;
    alvos += `<rect x="${i * passo}" y="${top}" width="${passo}" height="${bottom - top}" fill="transparent" data-dia="${d}"/>`;
    if (i % 5 === 4 || i === 29) rotulos += `<text x="${i * passo + passo / 2}" y="${H - 4}" text-anchor="middle">${d.slice(8, 10)}/${d.slice(5, 7)}</text>`;
  });
  el.querySelector("#v-grafico").innerHTML = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Entradas e saídas por dia nos últimos 30 dias">
    <line class="grade" x1="0" x2="${W}" y1="${top}" y2="${top}" stroke-dasharray="2 4"/><line class="grade" x1="0" x2="${W}" y1="${bottom}" y2="${bottom}" stroke-dasharray="2 4"/>
    <line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="var(--line-strong)" stroke-width="1"/>
    <text x="2" y="${top + 10}" style="text-anchor:start">${fmtNum(max)}</text><text x="2" y="${bottom - 3}" style="text-anchor:start">${fmtNum(max)}</text>
    ${barras}${rotulos}${alvos}</svg>`;
  const tip = el.querySelector("#v-tip"), svg = el.querySelector("#v-grafico svg");
  svg.addEventListener("mousemove", e => {
    const r = e.target.closest("[data-dia]"); if (!r) return tip.classList.add("hidden");
    const v = dados.get(r.dataset.dia), d = r.dataset.dia;
    tip.innerHTML = `<b>${d.slice(8, 10)}/${d.slice(5, 7)}</b><span><i class="sw" style="background:var(--primary)"></i>Entradas <b class="mono">${fmtNum(v.ent)}</b></span><span><i class="sw" style="background:var(--gold)"></i>Saídas <b class="mono">${fmtNum(v.sai)}</b></span>`;
    const box = el.querySelector("#v-grafico").getBoundingClientRect(), rr = r.getBoundingClientRect();
    tip.style.left = Math.min(box.width - 150, Math.max(0, rr.left - box.left + rr.width / 2 - 70)) + 18 + "px";
    tip.style.top = "8px";
    tip.classList.remove("hidden");
  });
  svg.addEventListener("mouseleave", () => tip.classList.add("hidden"));
  const comMov = dias.filter(d => dados.get(d).ent || dados.get(d).sai);
  el.querySelector("#v-tabela").innerHTML = comMov.length ? `<table class="tbl" style="margin-top:8px"><thead><tr><th>Dia</th><th class="num">Entradas</th><th class="num">Saídas</th></tr></thead><tbody>${comMov.map(d => `<tr><td>${d.slice(8, 10)}/${d.slice(5, 7)}</td><td class="num">${fmtNum(dados.get(d).ent)}</td><td class="num">${fmtNum(dados.get(d).sai)}</td></tr>`).join("")}</tbody></table>` : '<p style="margin-top:8px">Nenhuma entrada ou saída nos últimos 30 dias.</p>';
}

function atividade(el) {
  const ultimas = movimentacoes().slice(0, 7);
  el.querySelector("#v-atividade").innerHTML = ultimas.length ? ultimas.map(m => linhaTempo(m, { mostrarItem: true })).join("") : '<p class="muted small">Nenhum lançamento ainda.</p>';
}
