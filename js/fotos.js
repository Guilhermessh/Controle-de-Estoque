// Reduz a foto escolhida no navegador antes de salvar: uma miniatura que vai no próprio item
// (aparece nas listas) e uma versão maior, guardada à parte e carregada só no painel do item.

async function carregar(arquivo) {
  if (window.createImageBitmap) {
    try { return await createImageBitmap(arquivo, { imageOrientation: "from-image" }); } catch (e) { /* cai no <img> abaixo */ }
  }
  return new Promise((ok, falha) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => falha(new Error("Não foi possível abrir essa imagem."));
    img.src = URL.createObjectURL(arquivo);
  });
}

function reduzir(img, lado, qualidade, quadrado) {
  const w = img.width, h = img.height;
  const c = document.createElement("canvas");
  if (quadrado) {
    const s = Math.min(w, h);
    c.width = c.height = lado;
    c.getContext("2d").drawImage(img, (w - s) / 2, (h - s) / 2, s, s, 0, 0, lado, lado);
  } else {
    const escala = Math.min(1, lado / Math.max(w, h));
    c.width = Math.round(w * escala); c.height = Math.round(h * escala);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  }
  return c.toDataURL("image/jpeg", qualidade);
}

export async function prepararFoto(arquivo) {
  if (!arquivo || !arquivo.type.startsWith("image/")) throw Object.assign(new Error("Escolha um arquivo de imagem."), { userMessage: "Escolha um arquivo de imagem (JPG, PNG ou foto do celular)." });
  const img = await carregar(arquivo);
  let foto = reduzir(img, 720, .78, false);
  if (foto.length > 700000) foto = reduzir(img, 560, .7, false);
  return { miniatura: reduzir(img, 96, .72, true), foto };
}
