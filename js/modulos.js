// Definições dos módulos de estoque, tipos de movimentação e regras de status.
import { numero, diasAte, dataLocal } from "./util.js";

export const MODULOS = {
  materiais:  { id: "materiais",  col: "estoque",    titulo: "Materiais",  singular: "material", icone: "package",  perecivel: false },
  bebidas:    { id: "bebidas",    col: "bebidas",    titulo: "Bebidas",    singular: "bebida",   icone: "wine",     perecivel: true },
  patrimonio: { id: "patrimonio", col: "patrimonio", titulo: "Patrimônio", singular: "bem",      icone: "landmark", unico: true }
};
export const MODULOS_ESTOQUE = ["materiais", "bebidas"];
export const TODOS_MODULOS = Object.keys(MODULOS);

export const TIPOS_MOV = {
  entrada:       { rotulo: "Entrada",       icone: "arrow-down-left",    classe: "entrada" },
  saida:         { rotulo: "Saída",         icone: "arrow-up-right",     classe: "saida" },
  transferencia: { rotulo: "Transferência", icone: "arrow-right-left",   classe: "transferencia" },
  ajuste:        { rotulo: "Ajuste",        icone: "sliders-horizontal", classe: "ajuste" },
  cadastro:      { rotulo: "Cadastro",      icone: "plus",               classe: "entrada" },
  exclusao:      { rotulo: "Exclusão",      icone: "trash-2",            classe: "saida" },
  emprestimo:    { rotulo: "Empréstimo",    icone: "handshake",          classe: "saida" },
  devolucao:     { rotulo: "Devolução",     icone: "undo-2",             classe: "entrada" },
  manutencao:    { rotulo: "Manutenção",    icone: "wrench",             classe: "ajuste" },
  baixa:         { rotulo: "Baixa",         icone: "archive-x",          classe: "saida" },
  estorno:       { rotulo: "Estorno",       icone: "undo-2",             classe: "ajuste" },
  perda:         { rotulo: "Perda",         icone: "circle-x",           classe: "saida" }
};

export const MOTIVOS = {
  entrada: ["Compra", "Doação recebida", "Retorno de evento", "Devolução de outro setor", "Outro"],
  saida: ["Uso em evento", "Consumo interno", "Quebra ou perda", "Vencimento", "Descarte", "Doação", "Outro"],
  transferencia: ["Reorganização do acervo", "Uso em evento", "Outro"],
  ajuste: ["Inventário", "Correção de lançamento", "Outro"]
};

export const ESTADOS = ["Novo", "Bom", "Regular", "Ruim", "Inservível"];
export const SITUACOES = ["Em uso", "Em depósito", "Emprestado", "Em manutenção", "Baixado"];

export const CATEGORIAS_PADRAO = {
  bebidas: [["Água", "#1f5f8b"], ["Refrigerantes", "#b42318"], ["Sucos", "#c2711c"], ["Vinhos", "#7a1f3d"], ["Espumantes", "#b08a3e"], ["Cervejas", "#a76a00"], ["Destilados", "#5b4a8b"], ["Outras", "#64748b"]],
  patrimonio: [["Mobiliário", "#6b4423"], ["Eletrônicos", "#1f5f8b"], ["Prataria e Peças Nobres", "#7c8796"], ["Bandeiras e Têxteis", "#13325b"], ["Outros", "#64748b"]]
};

// Status de quantidade: zerado → baixo (≤ mínimo) → atenção (≤ 2× mínimo) → ok.
export function statusItem(item) {
  const q = numero(item.quantidade), min = numero(item.minimo);
  if (q <= 0) return "zerado";
  if (min > 0 && q <= min) return "baixo";
  if (min > 0 && q <= min * 2) return "atencao";
  return "ok";
}
export const STATUS_ROTULO = { zerado: ["Zerado", "badge-danger"], baixo: ["Abaixo do mínimo", "badge-danger"], atencao: ["Atenção", "badge-warn"], ok: ["Em estoque", "badge-ok"] };

// Lotes com saldo, do que vence antes para o que vence depois (sem validade por último).
export function lotesOrdenados(item) {
  return (item.lotes || []).filter(l => numero(l.quantidade) > 0)
    .sort((a, b) => (a.validade || "9999-99-99").localeCompare(b.validade || "9999-99-99"));
}
export function proximaValidade(item) {
  const lote = lotesOrdenados(item).find(l => l.validade);
  if (!lote) return null;
  return { validade: lote.validade, dias: diasAte(lote.validade), quantidade: numero(lote.quantidade) };
}
export function statusValidade(item, janela = 30) {
  const p = proximaValidade(item);
  if (!p) return null;
  if (p.dias < 0) return { ...p, classe: "badge-danger", rotulo: `Vencido há ${Math.abs(p.dias)} ${Math.abs(p.dias) === 1 ? "dia" : "dias"}`, tipo: "vencido" };
  if (p.dias === 0) return { ...p, classe: "badge-danger", rotulo: "Vence hoje", tipo: "vencendo" };
  if (p.dias <= janela) return { ...p, classe: "badge-warn", rotulo: `Vence em ${p.dias} ${p.dias === 1 ? "dia" : "dias"}`, tipo: "vencendo" };
  return { ...p, classe: "badge-outline", rotulo: dataLocal(p.validade).toLocaleDateString("pt-BR"), tipo: "ok" };
}

// Registros antigos não têm "tipo" nem "modulo": deduz pelo motivo e pela variação.
export function tipoMov(m) {
  if (m.tipo) return m.tipo;
  const motivo = String(m.motivo || "");
  if (motivo.startsWith("Cadastro")) return "cadastro";
  if (motivo.startsWith("Item excluído")) return "exclusao";
  if (motivo.startsWith("Empréstimo")) return "emprestimo";
  if (motivo.startsWith("Devolução")) return "devolucao";
  if (motivo.startsWith("Edição") || motivo.startsWith("Unificação")) return "ajuste";
  return numero(m.variacao) >= 0 ? "entrada" : "saida";
}
export const moduloMov = m => m.modulo || "materiais";

export function statusEmprestimo(e) {
  if (e.status === "devolvido") return "devolvido";
  const prazo = dataLocal(e.previsaoDevolucao);
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  return prazo && prazo < hoje ? "atrasado" : "ativo";
}

export const STATUS_EVENTO = {
  planejado: ["Planejado", "badge-info"],
  em_andamento: ["Itens fora", "badge-warn"],
  concluido: ["Concluído", "badge-ok"],
  cancelado: ["Cancelado", "badge-outline"]
};

// Tombamento vira o ID do documento: só letras, números, ponto e hífen.
export const idTombamento = t => String(t || "").trim().toUpperCase().replace(/\s+/g, "").replace(/[^A-Z0-9.\-]/g, "-");
