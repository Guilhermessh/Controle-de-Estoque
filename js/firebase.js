// Conexão com o Firebase (SDK modular, carregado direto do CDN do Google, sem build).
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAi37XzNiUevMmd0oDXSaXS0bbq4xCx2wk",
  authDomain: "invcerimonial.firebaseapp.com",
  projectId: "invcerimonial",
  storageBucket: "invcerimonial.firebasestorage.app",
  messagingSenderId: "683609235146",
  appId: "1:683609235146:web:31062d096810aba9075e33"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
