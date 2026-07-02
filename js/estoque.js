document.getElementById("data-atual").textContent = new Date().toLocaleDateString("pt-BR", {
  weekday: "long", year: "numeric", month: "long", day: "numeric"
});

// ── Navegação entre views ────────────────────────────────
const VIEWS = { dashboard: "view-dashboard", estoque: "view-estoque" };
const NAVS  = { dashboard: "nav-dashboard",  estoque: "nav-estoque"  };
const TITULOS = { dashboard: "Dashboard", estoque: "Estoque" };

window.irPara = function(view) {
  Object.entries(VIEWS).forEach(([k, id]) => {
    document.getElementById(id).classList.toggle("ativa", k === view);
  });
  Object.entries(NAVS).forEach(([k, id]) => {
    document.getElementById(id).classList.toggle("ativo", k === view);
  });
  document.getElementById("topbar-titulo-texto").textContent = TITULOS[view] || "Dashboard";
};

document.addEventListener("DOMContentLoaded", () => {

  // Proteção de rota
  auth.onAuthStateChanged(user => {
    if (!user) {
      window.location.href = "index.html";
    } else {
      const email = user.email || "";
      document.getElementById("user-email").textContent = email;
      document.getElementById("user-avatar").textContent = email[0]?.toUpperCase() || "M";
      iniciarApp();
    }
  });

  document.getElementById("btn-logout").addEventListener("click", async () => {
    if (confirm("Deseja realmente sair do sistema?")) {
      await auth.signOut();
      window.location.href = "index.html";
    }
  });

  document.getElementById("btn-exportar-top").addEventListener("click", () =>
    document.getElementById("btn-exportar").click()
  );

  // ── Estado ──────────────────────────────────────────────
  let todosItens   = [];
  let itemEditando = null;
  let filtroAtual  = "todos";
  let filtroLocal  = "todos";
  let buscaAtual   = "";
  const COLECAO    = "estoque";

  // DOM
  const tabelaBody      = document.getElementById("tabela-body");
  const semItens        = document.getElementById("sem-itens");
  const inputBusca      = document.getElementById("busca");
  const selectCategoria = document.getElementById("filtro-categoria");
  const selectLocal     = document.getElementById("filtro-local");
  const btnNovoItem     = document.getElementById("btn-novo-item");
  const modal           = document.getElementById("modal");
  const modalTitulo     = document.getElementById("modal-titulo");
  const formItem        = document.getElementById("form-item");
  const btnFecharModal  = document.getElementById("btn-fechar-modal");
  const btnCancelar     = document.getElementById("btn-cancelar");
  const toast           = document.getElementById("toast");
  const campos = {
    nome:        document.getElementById("f-nome"),
    categoria:   document.getElementById("f-categoria"),
    quantidade:  document.getElementById("f-quantidade"),
    minimo:      document.getElementById("f-minimo"),
    unidade:     document.getElementById("f-unidade"),
    localizacao: document.getElementById("f-localizacao"),
    observacao:  document.getElementById("f-observacao"),
  };

  // ── Firestore tempo real ─────────────────────────────────
  function iniciarApp() {
    db.collection(COLECAO).orderBy("nome").onSnapshot(snap => {
      todosItens = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      atualizarResumo();
      renderizarLocais();
      renderizarTabela();
      atualizarSelects();
    }, err => {
      console.error(err);
      mostrarToast("Erro ao carregar dados.", "erro");
    });
  }

  // ── Cards de resumo ──────────────────────────────────────
  function atualizarResumo() {
    const locais = new Set(todosItens.map(i => i.localizacao).filter(Boolean));
    const baixo  = todosItens.filter(i => i.quantidade <= i.minimo);
    document.getElementById("total-itens").textContent  = todosItens.length;
    document.getElementById("total-locais").textContent = locais.size;
    document.getElementById("total-baixo").textContent  = baixo.length;
    const cardBaixo = document.getElementById("card-baixo-estoque");
    cardBaixo.classList.toggle("alerta", baixo.length > 0);
    const icone = cardBaixo.querySelector(".card-icone");
    icone.className = "card-icone " + (baixo.length > 0 ? "vermelho" : "verde");
  }

  // ── Cards de localização (dashboard) ────────────────────
  function renderizarLocais() {
    const grid = document.getElementById("locais-grid");
    grid.innerHTML = "";

    if (todosItens.length === 0) {
      grid.innerHTML = `
        <div class="locais-vazio">
          <i class="ph ph-warehouse"></i>
          <p>Nenhum item cadastrado ainda. Clique em "Novo Item" para começar.</p>
        </div>`;
      return;
    }

    const grupos = {};
    todosItens.forEach(item => {
      const local = item.localizacao?.trim() || "__sem_local__";
      if (!grupos[local]) grupos[local] = [];
      grupos[local].push(item);
    });

    const locaisOrdenados = Object.keys(grupos).sort((a, b) => {
      if (a === "__sem_local__") return 1;
      if (b === "__sem_local__") return -1;
      return a.localeCompare(b, "pt-BR");
    });

    locaisOrdenados.forEach(local => {
      const itens      = grupos[local];
      const isSemLocal = local === "__sem_local__";
      const nomeLocal   = isSemLocal ? "Sem localização" : local;
      const baixo       = itens.filter(i => i.quantidade <= i.minimo).length;
      const medio       = itens.filter(i => i.quantidade > i.minimo && i.quantidade <= i.minimo * 2).length;

      const card = document.createElement("div");
      card.className = "local-card" + (isSemLocal ? " sem-local" : "");

      const iconeMap = [
        { k: ["arm","armar"],       ic: "ph-wardrobe" },
        { k: ["sala","salão"],      ic: "ph-armchair" },
        { k: ["desp","dispensa"],   ic: "ph-basket" },
        { k: ["coz","cozinha"],     ic: "ph-cooking-pot" },
        { k: ["estante","pratel"],  ic: "ph-bookmarks" },
        { k: ["box","caixa"],       ic: "ph-package" },
        { k: ["corredor"],          ic: "ph-path" },
        { k: ["gaveta"],            ic: "ph-tray" },
      ];
      let icone = "ph-map-pin";
      if (isSemLocal) icone = "ph-question";
      else {
        const nl = nomeLocal.toLowerCase();
        for (const { k, ic } of iconeMap) {
          if (k.some(t => nl.includes(t))) { icone = ic; break; }
        }
      }

      card.innerHTML = `
        <div class="local-card-header">
          <div class="local-icone"><i class="ph ${icone}"></i></div>
          <span class="local-nome">${esc(nomeLocal)}</span>
          <span class="local-badge">${itens.length} ITEM${itens.length !== 1 ? "S" : ""}</span>
        </div>
        <div class="local-card-body">
          ${itens.map(item => {
            const status = item.quantidade <= item.minimo ? "baixo"
                         : item.quantidade <= item.minimo * 2 ? "medio" : "ok";
            return `
            <div class="local-item">
              <div class="local-item-dot dot-${status}"></div>
              <span class="local-item-nome" title="${esc(item.nome)}">${esc(item.nome)}</span>
              <span class="local-item-cat">${esc(item.categoria || "—")}</span>
              <span class="local-item-qty ${status}">${item.quantidade} <small style="font-weight:400;font-size:0.68rem;color:inherit;font-family:var(--font-mono)">${esc(item.unidade||"un.")}</small></span>
            </div>`;
          }).join("")}
        </div>
        <div class="local-card-footer">
          ${baixo > 0 ? `<span class="local-stat alerta"><i class="ph ph-warning-circle"></i> ${baixo} ABAIXO DO MÍNIMO</span>` : ""}
          ${medio > 0 ? `<span class="local-stat atencao"><i class="ph ph-minus-circle"></i> ${medio} EM ATENÇÃO</span>` : ""}
          ${baixo === 0 && medio === 0 ? `<span class="local-stat sucesso"><i class="ph ph-check-circle"></i> ESTOQUE OK</span>` : ""}
        </div>`;

      grid.appendChild(card);
    });
  }

  // ── Tabela (view estoque) ────────────────────────────────
  function renderizarTabela() {
    let itens = [...todosItens];
    if (filtroAtual !== "todos") itens = itens.filter(i => i.categoria === filtroAtual);
    if (filtroLocal !== "todos") itens = itens.filter(i => (i.localizacao || "") === filtroLocal);
    if (buscaAtual) {
      const t = buscaAtual.toLowerCase();
      itens = itens.filter(i =>
        i.nome.toLowerCase().includes(t) ||
        (i.localizacao || "").toLowerCase().includes(t) ||
        (i.categoria   || "").toLowerCase().includes(t)
      );
    }
    tabelaBody.innerHTML = "";
    semItens.style.display = itens.length === 0 ? "flex" : "none";

    itens.forEach(item => {
      const sc = item.quantidade <= item.minimo ? "badge-baixo"
               : item.quantidade <= item.minimo * 2 ? "badge-medio" : "badge-ok";
      const sl = item.quantidade <= item.minimo ? "Baixo"
               : item.quantidade <= item.minimo * 2 ? "Médio" : "OK";
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>
          <div class="item-nome">${esc(item.nome)}</div>
          ${item.observacao ? `<div class="item-obs">${esc(item.observacao)}</div>` : ""}
        </td>
        <td><span class="badge-cat">${esc(item.categoria||"—")}</span></td>
        <td>
          <div class="qty-wrapper">
            <button class="btn-qty" onclick="alterarQuantidade('${item.id}',-1)">−</button>
            <span class="qty-valor">${item.quantidade} <small>${esc(item.unidade||"un.")}</small></span>
            <button class="btn-qty" onclick="alterarQuantidade('${item.id}',1)">+</button>
          </div>
        </td>
        <td>${item.minimo} ${esc(item.unidade||"un.")}</td>
        <td><span class="badge-status ${sc}">${sl}</span></td>
        <td>${esc(item.localizacao||"—")}</td>
        <td>
          <div class="acoes">
            <button class="btn-acao btn-editar" onclick="abrirEdicao('${item.id}')" title="Editar"><i class="ph ph-pencil-simple"></i></button>
            <button class="btn-acao btn-excluir" onclick="confirmarExclusao('${item.id}','${esc(item.nome)}')" title="Excluir"><i class="ph ph-trash"></i></button>
          </div>
        </td>`;
      tabelaBody.appendChild(tr);
    });
  }

  // ── Selects de filtro ────────────────────────────────────
  function atualizarSelects() {
    const catAtual   = selectCategoria.value;
    const localAtual = selectLocal.value;

    const cats   = [...new Set(todosItens.map(i => i.categoria).filter(Boolean))].sort();
    const locais = [...new Set(todosItens.map(i => i.localizacao).filter(Boolean))].sort();

    selectCategoria.innerHTML = '<option value="todos">Todas as categorias</option>';
    cats.forEach(c => {
      const o = document.createElement("option");
      o.value = c; o.textContent = c;
      if (c === catAtual) o.selected = true;
      selectCategoria.appendChild(o);
    });

    selectLocal.innerHTML = '<option value="todos">Todas as localizações</option>';
    locais.forEach(l => {
      const o = document.createElement("option");
      o.value = l; o.textContent = l;
      if (l === localAtual) o.selected = true;
      selectLocal.appendChild(o);
    });
  }

  inputBusca.addEventListener("input",  e => { buscaAtual  = e.target.value; renderizarTabela(); });
  selectCategoria.addEventListener("change", e => { filtroAtual = e.target.value; renderizarTabela(); });
  selectLocal.addEventListener("change",     e => { filtroLocal = e.target.value; renderizarTabela(); });

  // ── Modal ────────────────────────────────────────────────
  btnNovoItem.addEventListener("click", () => abrirModal());

  function abrirModal(item = null) {
    itemEditando = item?.id ?? null;
    modalTitulo.textContent = item ? "Editar Item" : "Novo Item";
    formItem.reset();
    if (item) {
      campos.nome.value        = item.nome        || "";
      campos.categoria.value   = item.categoria   || "";
      campos.quantidade.value  = item.quantidade  ?? "";
      campos.minimo.value      = item.minimo      ?? "";
      campos.unidade.value     = item.unidade     || "";
      campos.localizacao.value = item.localizacao || "";
      campos.observacao.value  = item.observacao  || "";
    }
    modal.classList.add("aberto");
    campos.nome.focus();
  }

  function fecharModal() { modal.classList.remove("aberto"); itemEditando = null; }
  btnFecharModal.addEventListener("click", fecharModal);
  btnCancelar.addEventListener("click", fecharModal);
  modal.addEventListener("click", e => { if (e.target === modal) fecharModal(); });

  // ── Salvar ───────────────────────────────────────────────
  formItem.addEventListener("submit", async e => {
    e.preventDefault();
    const dados = {
      nome:        campos.nome.value.trim(),
      categoria:   campos.categoria.value.trim(),
      quantidade:  Number(campos.quantidade.value),
      minimo:      Number(campos.minimo.value),
      unidade:     campos.unidade.value.trim() || "un.",
      localizacao: campos.localizacao.value.trim(),
      observacao:  campos.observacao.value.trim(),
      atualizadoEm: firebase.firestore.FieldValue.serverTimestamp(),
    };
    if (!dados.nome) { alert("Informe o nome do item."); return; }
    const btnSalvar = document.getElementById("btn-salvar");
    btnSalvar.disabled = true;
    try {
      if (itemEditando) {
        await db.collection(COLECAO).doc(itemEditando).update(dados);
        mostrarToast("Item atualizado com sucesso!");
      } else {
        dados.criadoEm = firebase.firestore.FieldValue.serverTimestamp();
        await db.collection(COLECAO).add(dados);
        mostrarToast("Item adicionado com sucesso!");
      }
      fecharModal();
    } catch (err) {
      console.error(err);
      mostrarToast("Erro ao salvar item.", "erro");
    } finally {
      btnSalvar.disabled = false;
    }
  });

  // ── Funções globais ──────────────────────────────────────
  window.abrirEdicao = id => {
    const item = todosItens.find(i => i.id === id);
    if (item) abrirModal(item);
  };
  window.confirmarExclusao = (id, nome) => {
    if (confirm(`Deseja excluir o item "${nome}"?\n\nEssa ação não pode ser desfeita.`))
      db.collection(COLECAO).doc(id).delete()
        .then(() => mostrarToast("Item excluído."))
        .catch(() => mostrarToast("Erro ao excluir.", "erro"));
  };
  window.alterarQuantidade = async (id, delta) => {
    const item = todosItens.find(i => i.id === id);
    if (!item) return;
    await db.collection(COLECAO).doc(id).update({
      quantidade: Math.max(0, item.quantidade + delta),
      atualizadoEm: firebase.firestore.FieldValue.serverTimestamp()
    }).catch(() => mostrarToast("Erro ao atualizar.", "erro"));
  };

  // ── Exportar CSV ─────────────────────────────────────────
  document.getElementById("btn-exportar").addEventListener("click", () => {
    if (!todosItens.length) { mostrarToast("Nenhum item para exportar.", "aviso"); return; }
    const cab = ["Nome","Categoria","Quantidade","Unidade","Mínimo","Localização","Observação"];
    const lin = todosItens.map(i =>
      [i.nome,i.categoria,i.quantidade,i.unidade,i.minimo,i.localizacao,i.observacao]
      .map(v => `"${(v??"").toString().replace(/"/g,'""')}"`)
      .join(";")
    );
    const csv  = [cab.join(";"), ...lin].join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement("a"); a.href = url;
    a.download = `estoque_${new Date().toISOString().slice(0,10)}.csv`;
    a.click(); URL.revokeObjectURL(url);
    mostrarToast("Relatório exportado!");
  });

  // ── Toast ────────────────────────────────────────────────
  let toastTimer;
  function mostrarToast(msg, tipo = "sucesso") {
    clearTimeout(toastTimer);
    toast.textContent = msg;
    toast.className   = `toast toast-${tipo} visivel`;
    toastTimer = setTimeout(() => toast.classList.remove("visivel"), 3500);
  }

  // ── Sanitizar ────────────────────────────────────────────
  function esc(str) {
    return String(str ?? "")
      .replace(/&/g,"&amp;").replace(/</g,"&lt;")
      .replace(/>/g,"&gt;").replace(/"/g,"&quot;");
  }
});