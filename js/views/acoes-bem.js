// Ações sobre um bem patrimonial: transferir, manutenção, retorno, baixa.
import { ESTADOS } from "../modulos.js";
import { locais } from "../store.js";
import { esc } from "../util.js";
import { abrir, ic, opcoes, dadosForm, ocupado, toast, erro, confirmar } from "../ui.js";
import { movimentarBem, excluirItem } from "../ops.js";
import { imprimirGuia } from "./guia.js";
import { formBem, formEmprestimo } from "./formularios.js";

const CONFIG = {
  transferencia: { titulo: "Transferir bem", botao: "Transferir", icone: "arrow-right-left" },
  manutencao: { titulo: "Enviar para manutenção", botao: "Registrar envio", icone: "wrench" },
  retorno: { titulo: "Registrar retorno da manutenção", botao: "Registrar retorno", icone: "undo-2" },
  baixa: { titulo: "Dar baixa no bem", botao: "Dar baixa", icone: "archive-x" }
};
const MOTIVOS_BAIXA = ["Inservível", "Extravio ou furto", "Doação", "Transferência para outro órgão", "Outro"];

export function acaoBem(bem, acao) {
  const c = CONFIG[acao];
  const campos = {
    transferencia: `
      <div class="field"><label class="req">Novo local</label><select class="select" name="destino">${opcoes(locais("patrimonio").map(l => l.nome), bem.localizacao)}</select></div>
      <div class="field"><label for="ab-resp">Responsável</label><input class="input" id="ab-resp" name="responsavel" value="${esc(bem.responsavel || "")}" /></div>
      <div class="field"><label for="ab-mot">Motivo</label><input class="input" id="ab-mot" name="motivo" placeholder="Ex.: uso no gabinete" /></div>`,
    manutencao: `
      <div class="field"><label for="ab-dest">Onde vai ser feita</label><input class="input" id="ab-dest" name="destino" placeholder="Empresa ou setor" /></div>
      <div class="field"><label for="ab-mot">Problema</label><input class="input" id="ab-mot" name="motivo" placeholder="Ex.: estofado rasgado" /></div>`,
    retorno: `<div class="field"><label>Estado após a manutenção</label><select class="select" name="estado">${opcoes(ESTADOS, bem.estado || "Bom")}</select></div>`,
    baixa: `
      <div class="aviso erro">${ic("triangle-alert")}<span>A baixa tira o bem do acervo ativo. O cadastro e o histórico continuam disponíveis para consulta.</span></div>
      <div class="field"><label class="req">Motivo da baixa</label><select class="select" name="motivo">${opcoes(MOTIVOS_BAIXA, "")}</select></div>`
  }[acao];
  const d = abrir({
    classe: "", eyebrow: `Tombamento ${bem.tombamento}`, titulo: c.titulo, sub: esc(bem.descricao),
    corpo: `<form id="form-acao-bem" class="stack" novalidate>${campos}
      <div class="field"><label for="ab-doc">Nº do documento</label><input class="input mono" id="ab-doc" name="documento" placeholder="Processo SEI, memorando…" /></div>
      <div class="field"><label for="ab-obs">Observação</label><textarea class="textarea" id="ab-obs" name="observacao"></textarea></div></form>`,
    rodape: `<button class="btn btn-secondary" type="button" data-fechar>Cancelar</button><button class="btn ${acao === "baixa" ? "btn-danger" : "btn-primary"}" type="submit" form="form-acao-bem" id="btn-acao-bem">${ic(c.icone)}${c.botao}</button>`
  });
  d.el.querySelector("#form-acao-bem").addEventListener("submit", e => {
    e.preventDefault();
    const dados = dadosForm(e.currentTarget);
    if (acao === "baixa" && !dados.motivo) return toast("Escolha o motivo da baixa.", "aviso");
    ocupado(d.el.querySelector("#btn-acao-bem"), async () => {
      try {
        const guia = await movimentarBem(bem.id, acao, dados);
        d.fechar();
        if (guia) toast(`Transferência registrada · termo nº ${guia.numero}.`, "sucesso", { acao: "Imprimir termo", onAcao: () => imprimirGuia(guia), duracao: 9000 });
        else toast({ manutencao: "Envio para manutenção registrado.", retorno: "Retorno registrado.", baixa: "Baixa registrada." }[acao]);
      } catch (err) { erro(err); }
    });
  });
}

export function acoesBem(bem) {
  if (!bem) return [];
  const baixado = bem.situacao === "Baixado", manut = bem.situacao === "Em manutenção", emp = bem.situacao === "Emprestado";
  const lista = [];
  if (!baixado) {
    lista.push({ rotulo: "Transferir local ou responsável", icone: "arrow-right-left", acao: () => acaoBem(bem, "transferencia") });
    if (manut) lista.push({ rotulo: "Registrar retorno da manutenção", icone: "undo-2", acao: () => acaoBem(bem, "retorno") });
    else if (!emp) lista.push({ rotulo: "Enviar para manutenção", icone: "wrench", acao: () => acaoBem(bem, "manutencao") },
      { rotulo: "Emprestar", icone: "handshake", acao: () => formEmprestimo({ modulo: "patrimonio", itemId: bem.id }) });
    lista.push({ rotulo: "Editar cadastro", icone: "pencil", acao: () => formBem(bem) }, "-");
    if (!emp && !manut) lista.push({ rotulo: "Dar baixa", icone: "archive-x", perigo: true, acao: () => acaoBem(bem, "baixa") });
  }
  lista.push({ rotulo: "Excluir cadastro (lançado por engano)", icone: "trash-2", perigo: true, acao: async () => {
    if (!await confirmar({ titulo: `Excluir o bem ${esc(bem.tombamento)}?`, mensagem: "Use só para cadastro feito por engano. Para tirar um bem do acervo, use Dar baixa. A exclusão fica registrada no histórico.", confirmar: "Excluir", perigo: true })) return;
    try { await excluirItem("patrimonio", bem.id); toast("Cadastro excluído."); } catch (err) { erro(err); }
  } });
  return lista;
}
