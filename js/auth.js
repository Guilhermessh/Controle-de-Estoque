document.addEventListener("DOMContentLoaded", () => {

  auth.onAuthStateChanged(user => {
    if (user) window.location.href = "dashboard.html";
  });

  const form        = document.getElementById("login-form");
  const emailInput  = document.getElementById("email");
  const senhaInput  = document.getElementById("password");
  const btnSubmit   = document.getElementById("submit-btn");
  const btnText     = document.getElementById("btn-text");
  const btnArrow    = document.getElementById("btn-arrow");
  const btnSpinner  = document.getElementById("btn-spinner");
  const errorBox    = document.getElementById("error-box");
  const errorText   = document.getElementById("error-text");
  const togglePass  = document.getElementById("toggle-password");
  const eyeIcon     = document.getElementById("eye-icon");

  const EYE_ABERTO  = '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>';
  const EYE_FECHADO = '<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/>';

  togglePass.addEventListener("click", () => {
    const tipo = senhaInput.type === "password" ? "text" : "password";
    senhaInput.type = tipo;
    eyeIcon.innerHTML = tipo === "password" ? EYE_ABERTO : EYE_FECHADO;
  });

  form.addEventListener("submit", async e => {
    e.preventDefault();
    errorBox.classList.remove("visivel");

    const email = emailInput.value.trim();
    const senha = senhaInput.value;
    if (!email || !senha) { mostrarErro("Preencha todos os campos."); return; }

    setCarregando(true);
    try {
      await auth.signInWithEmailAndPassword(email, senha);
    } catch (err) {
      setCarregando(false);
      tratarErro(err.code);
    }
  });

  function setCarregando(ativo) {
    btnSubmit.disabled = ativo;
    btnText.textContent = ativo ? "Entrando…" : "Entrar no sistema";
    btnArrow.classList.toggle("hidden", ativo);
    btnSpinner.classList.toggle("hidden", !ativo);
  }

  function mostrarErro(msg) {
    errorText.textContent = msg;
    errorBox.classList.add("visivel");
  }

  function tratarErro(code) {
    const m = {
      "auth/user-not-found":         "Usuário não encontrado.",
      "auth/wrong-password":         "Senha incorreta.",
      "auth/invalid-email":          "E-mail inválido.",
      "auth/too-many-requests":      "Muitas tentativas. Aguarde alguns minutos.",
      "auth/invalid-credential":     "Credenciais inválidas. Verifique e-mail e senha.",
      "auth/network-request-failed": "Sem conexão com a internet."
    };
    mostrarErro(m[code] || "Erro ao entrar. Tente novamente.");
  }
});