// Entrada da API na Vercel: a Vercel transforma este arquivo em uma função
// e o vercel.json manda todas as chamadas /api/... para cá.
import { createApp } from '../server/src/app.js';

export default createApp();
