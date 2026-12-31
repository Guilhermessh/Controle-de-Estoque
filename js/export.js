// Exportação para Excel (ExcelJS carregado só quando necessário).
import { MODULOS, statusItem, STATUS_ROTULO, statusEmprestimo, lotesOrdenados, statusValidade, tipoMov, moduloMov, TIPOS_MOV, STATUS_EVENTO } from "./modulos.js";
import { state, itens, movimentacoes } from "./store.js";
import { numero, toDate, dataLocal, ordenarPt, soma, isoDia } from "./util.js";
import { toast } from "./ui.js";

const AZUL = "13325B", AZUL2 = "1F5F8B", OURO = "B08A3E", BRANCO = "FFFFFF", CLARO = "E9EFF7", BORDA = "D9E1EA", VERMELHO = "B42318", VERDE = "157347";

function carregarExcel() {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  return new Promise((ok, falha) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js";
    s.onload = () => ok(window.ExcelJS);
    s.onerror = () => falha(new Error("Não foi possível carregar o gerador de planilhas. Verifique a internet."));
    document.head.appendChild(s);
  });
}

function titulo(ws, texto, sub, ultimaColuna) {
  ws.mergeCells(`A1:${ultimaColuna}1`); ws.mergeCells(`A2:${ultimaColuna}2`);
  Object.assign(ws.getCell("A1"), { value: texto, font: { name: "Aptos Display", size: 18, bold: true, color: { argb: BRANCO } }, fill: { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } }, alignment: { vertical: "middle", indent: 1 } });
  Object.assign(ws.getCell("A2"), { value: sub, font: { name: "Aptos", size: 9, color: { argb: "D8E5EE" } }, fill: { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } }, alignment: { vertical: "middle", indent: 1 } });
  ws.getRow(1).height = 32; ws.getRow(2).height = 20;
}
function tabela(ws, cabecalho, linhas, larguras) {
  ws.columns = larguras.map(w => ({ width: w }));
  ws.addRow([]);
  ws.addRow(cabecalho);
  linhas.forEach(l => ws.addRow(l));
  const h = 4, fim = ws.rowCount;
  ws.getRow(h).height = 22;
  ws.getRow(h).eachCell(c => { c.font = { name: "Aptos", size: 9, bold: true, color: { argb: BRANCO } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL2 } }; c.alignment = { vertical: "middle" }; c.border = { bottom: { style: "thin", color: { argb: OURO } } }; });
  for (let r = h + 1; r <= fim; r++) {
    const row = ws.getRow(r); row.height = 19;
    row.eachCell({ includeEmpty: true }, c => { c.font = { name: "Aptos", size: 9, color: { argb: "243746" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: r % 2 ? "F6F9FB" : BRANCO } }; c.border = { bottom: { style: "hair", color: { argb: BORDA } } }; c.alignment = { vertical: "middle" }; });
  }
  if (fim > h) ws.autoFilter = { from: { row: h, column: 1 }, to: { row: fim, column: cabecalho.length } };
  ws.views = [{ state: "frozen", ySplit: h }];
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: .25, right: .25, top: .5, bottom: .5, header: .2, footer: .2 } };
}
const realcar = (ws, coluna, regras) => { for (let r = 5; r <= ws.rowCount; r++) { const c = ws.getCell(`${coluna}${r}`); const cor = regras[c.value]; if (cor) c.font = { name: "Aptos", size: 9, bold: true, color: { argb: cor } }; } };

async function baixar(wb, nome) {
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a"); a.href = url; a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
const novoWb = ExcelJS => { const wb = new ExcelJS.Workbook(); wb.creator = "Cerimonial da Presidência — TJRJ"; wb.created = new Date(); return wb; };
const agora = () => new Date().toLocaleString("pt-BR");

function abaMovimentacoes(wb, lista, nome = "Movimentações") {
  const ws = wb.addWorksheet(nome);
  titulo(ws, "HISTÓRICO DE MOVIMENTAÇÕES", `Entradas, saídas, transferências e ajustes · gerado em ${agora()}`, "M");
  tabela(ws, ["Data e hora", "Estoque", "Tipo", "Item", "Variação", "Saldo", "Unidade", "Origem", "Destino", "Motivo", "Evento", "Guia", "Registrado por"],
    lista.map(m => [toDate(m.criadoEm), MODULOS[moduloMov(m)].titulo, TIPOS_MOV[tipoMov(m)]?.rotulo || "", m.itemNome, numero(m.variacao), numero(m.saldo), m.unidade || "", m.origem || "", m.destino || "", m.motivo || "", m.evento || "", m.guiaNumero || "", m.usuarioEmail || ""]),
    [17, 12, 14, 32, 10, 10, 9, 14, 14, 30, 26, 11, 28]);
  ws.getColumn(1).numFmt = "dd/mm/yyyy hh:mm"; ws.getColumn(5).numFmt = "+#,##0;-#,##0;0"; ws.getColumn(6).numFmt = "#,##0";
}

export async function exportarExcel() {
  let ExcelJS;
  try { ExcelJS = await carregarExcel(); } catch (err) { return toast(err.message, "erro"); }
  toast("Gerando a planilha…", "info", { duracao: 2500 });
  const wb = novoWb(ExcelJS);
  const ordenados = m => [...itens(m)].sort((a, b) => ordenarPt(a.nome || a.descricao, b.nome || b.descricao));
  const bens = itens("patrimonio"), ativos = state.emprestimos.filter(e => e.status !== "devolvido");

  const resumo = wb.addWorksheet("Resumo", { properties: { tabColor: { argb: OURO } } });
  titulo(resumo, "RELATÓRIO DO ACERVO E ESTOQUE", `Cerimonial da Presidência · gerado em ${agora()}`, "C");
  tabela(resumo, ["Indicador", "Valor", "Observação"], [
    ["Materiais cadastrados", itens("materiais").length, `${soma(itens("materiais"), i => i.quantidade)} unidades`],
    ["Materiais abaixo do mínimo ou zerados", itens("materiais").filter(i => ["zerado", "baixo"].includes(statusItem(i))).length, ""],
    ["Bebidas cadastradas", itens("bebidas").length, `${soma(itens("bebidas"), i => i.quantidade)} unidades`],
    ["Bebidas vencidas ou vencendo em 30 dias", itens("bebidas").filter(i => ["vencido", "vencendo"].includes(statusValidade(i)?.tipo)).length, ""],
    ["Eventos com itens fora", state.eventos.filter(e => e.status === "em_andamento").length, ""],
    ["Bens patrimoniais ativos", bens.filter(b => b.situacao !== "Baixado").length, `${bens.filter(b => b.situacao === "Em manutenção").length} em manutenção`],
    ["Empréstimos ativos", ativos.length, `${ativos.filter(e => statusEmprestimo(e) === "atrasado").length} atrasados`]
  ], [44, 14, 34]);

  const est = wb.addWorksheet("Materiais", { properties: { tabColor: { argb: AZUL2 } } });
  titulo(est, "MATERIAIS", "Quantidades, mínimos e locais", "H");
  tabela(est, ["Item", "Categoria", "Local", "Quantidade", "Unidade", "Mínimo", "Status", "Observação"],
    ordenados("materiais").map(i => [i.nome, i.categoria, i.localizacao, numero(i.quantidade), i.unidade, numero(i.minimo), STATUS_ROTULO[statusItem(i)][0], i.observacao]), [34, 22, 14, 12, 9, 10, 16, 40]);
  realcar(est, "G", { "Zerado": VERMELHO, "Abaixo do mínimo": VERMELHO, "Em estoque": VERDE });

  ["bebidas"].forEach(mod => {
    const ws = wb.addWorksheet(MODULOS[mod].titulo, { properties: { tabColor: { argb: "7A1F3D" } } });
    titulo(ws, MODULOS[mod].titulo.toUpperCase(), "Saldo por item e próxima validade", "J");
    tabela(ws, ["Item", "Categoria", "Marca", "Apresentação", "Local", "Quantidade", "Unidade", "Mínimo", "Próxima validade", "Lotes"],
      ordenados(mod).map(i => { const p = statusValidade(i); return [i.nome, i.categoria, i.marca, i.apresentacao, i.localizacao, numero(i.quantidade), i.unidade, numero(i.minimo), p ? dataLocal(p.validade) : null, lotesOrdenados(i).map(l => `${l.validade ? l.validade.split("-").reverse().join("/") : "sem validade"}: ${l.quantidade}`).join(" · ")]; }),
      [30, 18, 16, 18, 14, 11, 9, 9, 15, 40]);
    ws.getColumn(9).numFmt = "dd/mm/yyyy";
  });

  const pat = wb.addWorksheet("Patrimônio", { properties: { tabColor: { argb: OURO } } });
  titulo(pat, "BENS PATRIMONIAIS", "Um registro por tombamento", "L");
  tabela(pat, ["Tombamento", "Descrição", "Categoria", "Marca", "Modelo", "Nº de série", "Local", "Responsável", "Estado", "Situação", "Aquisição", "Valor (R$)"],
    [...bens].sort((a, b) => ordenarPt(a.tombamento, b.tombamento)).map(b => [b.tombamento, b.descricao, b.categoria, b.marca, b.modelo, b.numeroSerie, b.localizacao, b.responsavel, b.estado, b.situacao, b.dataAquisicao ? dataLocal(b.dataAquisicao) : null, b.valor == null || b.valor === "" ? null : numero(b.valor)]),
    [14, 34, 20, 14, 14, 16, 14, 24, 11, 15, 12, 12]);
  pat.getColumn(11).numFmt = "dd/mm/yyyy"; pat.getColumn(12).numFmt = "#,##0.00";

  const emp = wb.addWorksheet("Empréstimos");
  titulo(emp, "EMPRÉSTIMOS", "Itens cedidos, responsáveis e prazos", "J");
  tabela(emp, ["Item", "Estoque", "Quantidade", "Responsável", "Setor", "Contato", "Finalidade", "Saída", "Previsão", "Situação"],
    state.emprestimos.map(e => [e.itemNome, MODULOS[e.modulo === "patrimonio" ? "patrimonio" : "materiais"].titulo, numero(e.quantidade), e.responsavel, e.setor, e.contato, e.finalidade, toDate(e.criadoEm), dataLocal(e.previsaoDevolucao), { ativo: "Ativo", atrasado: "Atrasado", devolvido: "Devolvido" }[statusEmprestimo(e)]]),
    [30, 12, 11, 26, 18, 22, 32, 16, 12, 12]);
  emp.getColumn(8).numFmt = "dd/mm/yyyy hh:mm"; emp.getColumn(9).numFmt = "dd/mm/yyyy";
  realcar(emp, "J", { "Atrasado": VERMELHO, "Devolvido": VERDE });

  const ev = wb.addWorksheet("Eventos");
  titulo(ev, "EVENTOS", "Saída e retorno dos itens por evento", "J");
  tabela(ev, ["Evento", "Data", "Local", "Situação", "Item", "Saiu", "Voltou", "Quebrou", "Perdeu", "Consumido"],
    state.eventos.flatMap(e => (e.itens || []).length ? e.itens.map(i => [e.nome, dataLocal(e.data), e.local, STATUS_EVENTO[e.status]?.[0] || e.status, i.itemNome, numero(i.saiu), numero(i.voltou), numero(i.quebrou), numero(i.perdeu), numero(i.consumiu)]) : [[e.nome, dataLocal(e.data), e.local, STATUS_EVENTO[e.status]?.[0] || e.status, "", null, null, null, null, null]]),
    [32, 12, 22, 13, 32, 9, 9, 9, 9, 11]);
  ev.getColumn(2).numFmt = "dd/mm/yyyy";

  abaMovimentacoes(wb, movimentacoes());
  await baixar(wb, `acervo_cerimonial_${isoDia()}.xlsx`);
  toast("Planilha gerada.");
}

export async function exportarMovimentacoes(lista) {
  if (!lista.length) return toast("Não há lançamentos nesse filtro.", "aviso");
  let ExcelJS;
  try { ExcelJS = await carregarExcel(); } catch (err) { return toast(err.message, "erro"); }
  const wb = novoWb(ExcelJS);
  abaMovimentacoes(wb, lista);
  await baixar(wb, `movimentacoes_cerimonial_${isoDia()}.xlsx`);
  toast(`Planilha gerada com ${lista.length} lançamentos.`);
}
