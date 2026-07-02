const firebaseConfig = {
  apiKey: "AIzaSyAi37XzNiUevMmd0oDXSaXS0bbq4xCx2wk",
  authDomain: "invcerimonial.firebaseapp.com",
  projectId: "invcerimonial",
  storageBucket: "invcerimonial.firebasestorage.app",
  messagingSenderId: "683609235146",
  appId: "1:683609235146:web:31062d096810aba9075e33"
};
firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db   = firebase.firestore();

// ── stats do painel esquerdo (somente leitura, opcional) ──
db.collection("estoque").onSnapshot(snap => {
  const itens = snap.docs.map(d => d.data());
  const baixo = itens.filter(i => i.quantidade <= i.minimo).length;
  const locais = new Set(itens.map(i => i.localizacao).filter(Boolean));
  document.getElementById("stat-itens").textContent  = itens.length;
  document.getElementById("stat-baixo").textContent  = baixo;
  document.getElementById("stat-locais").textContent = locais.size;
}, () => {
  // Se não autenticado ainda, Firestore pode bloquear leitura — mantém "—"
});