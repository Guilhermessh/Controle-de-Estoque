import { auth } from "./firebase.js";
import { onAuthStateChanged, signInWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

const $ = id => document.getElementById(id);
const icones = () => window.lucide?.createIcons();

onAuthStateChanged(auth, user => { if (user) window.location.replace("dashboard.html" + location.search); });

const MENSAGENS = {
  "auth/invalid-email": "Esse e-mail não é válido. Confira e tente de novo.",
  "auth/user-not-found": "E-mail ou senha incorretos.",
  "auth/wrong-password": "E-mail ou senha incorretos.",
  "auth/invalid-credential": "E-mail ou senha incorretos.",
  "auth/too-many-requests": "Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.",
  "auth/network-request-failed": "Sem conexão com a internet. Verifique a rede e tente de novo."
};

function mostrarErro(msg) { $("erro-texto").textContent = msg; $("erro").classList.remove("hidden"); }

$("login-form").addEventListener("submit", async e => {
  e.preventDefault();
  $("erro").classList.add("hidden");
  const email = $("email").value.trim(), senha = $("password").value;
  if (!email || !senha) return mostrarErro("Preencha o e-mail e a senha.");
  $("submit-btn").disabled = true; $("btn-text").textContent = "Entrando…";
  try { await signInWithEmailAndPassword(auth, email, senha); }
  catch (err) {
    mostrarErro(MENSAGENS[err.code] || "Não foi possível entrar. Tente de novo.");
    $("submit-btn").disabled = false; $("btn-text").textContent = "Entrar";
  }
});

$("toggle-password").addEventListener("click", () => {
  const visivel = $("password").type === "password";
  $("password").type = visivel ? "text" : "password";
  $("toggle-password").setAttribute("aria-pressed", String(visivel));
  $("toggle-password").setAttribute("aria-label", visivel ? "Ocultar senha" : "Mostrar senha");
  $("toggle-password").innerHTML = `<i data-lucide="${visivel ? "eye-off" : "eye"}"></i>`;
  icones();
});

function aplicarTema(tema) {
  document.documentElement.dataset.theme = tema;
  $("theme-toggle").innerHTML = `<i data-lucide="${tema === "dark" ? "sun" : "moon"}"></i>`;
  icones();
}
$("theme-toggle").addEventListener("click", () => {
  const tema = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  try { localStorage.setItem("invcerimonial-tema", tema); } catch (e) {}
  aplicarTema(tema);
});

window.addEventListener("load", () => aplicarTema(document.documentElement.dataset.theme));
