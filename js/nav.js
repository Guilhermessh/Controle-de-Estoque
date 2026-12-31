// Rotas por hash: #/materiais?local=Armário%2010
export function rotaAtual() {
  const h = location.hash.replace(/^#\/?/, "");
  const [caminho, qs] = h.split("?");
  return { nome: decodeURIComponent(caminho || ""), params: Object.fromEntries(new URLSearchParams(qs || "")) };
}
export function navegar(nome, params) {
  const limpos = params ? Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "")) : null;
  const qs = limpos && Object.keys(limpos).length ? "?" + new URLSearchParams(limpos) : "";
  const destino = "#/" + nome + qs;
  if (location.hash === destino) window.dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = destino;
}
