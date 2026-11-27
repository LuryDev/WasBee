// Ponto de entrada NO SEU COMPUTADOR: liga o servidor e as rotinas automáticas.
// (Na Vercel quem é usado é o api/index.js, na raiz do projeto.)
import { env } from './config/env.js';
import { createApp } from './app.js';
import { startJobs } from './jobs/index.js';

createApp().listen(env.port, () => {
  console.log(`WasBee rodando em http://localhost:${env.port}`);
  if (!env.teamPassword && process.env.NODE_ENV === 'production') {
    console.warn('ATENÇÃO: TEAM_PASSWORD vazio. Qualquer pessoa com o link consegue acessar o sistema.');
  }
  startJobs();
});
