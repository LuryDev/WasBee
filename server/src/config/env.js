// Lê o arquivo .env da RAIZ do repositório (no seu computador) e expõe as configurações num só lugar.
// Na Vercel não existe .env: as variáveis vêm de Settings > Environment Variables.
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, '../../../.env') });

export const env = {
  port: Number(process.env.PORT || 3001),
  databaseUrl: process.env.DATABASE_URL,
  databaseSsl: process.env.DATABASE_SSL === 'true',
  companyName: process.env.COMPANY_NAME || 'WasBee',
  // Anexos: Supabase Storage (obrigatório na Vercel). Sem essas variáveis, usa uma pasta local (só no seu computador).
  supabaseUrl: (process.env.SUPABASE_URL || '').replace(/\/+$/, ''),
  supabaseKey: process.env.SUPABASE_SECRET_KEY || '',
  storageBucket: process.env.STORAGE_BUCKET || 'wasbee-anexos',
  uploadDir: path.resolve(process.env.UPLOAD_DIR || path.resolve(here, '../../uploads')),
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB || 20),
  cronSecret: process.env.CRON_SECRET || '',
  // Código para criar o primeiro administrador pela tela de login (se vazio, vale o CRON_SECRET)
  setupCode: process.env.SETUP_CODE || process.env.CRON_SECRET || '',
  timezone: 'America/Sao_Paulo',
  isProd: process.env.NODE_ENV === 'production' || !!process.env.VERCEL,
  serverless: !!process.env.VERCEL, // true quando roda como função na Vercel
};

if (!env.databaseUrl) {
  throw new Error('Faltou DATABASE_URL. No computador: copie .env.example para .env. Na Vercel: Settings > Environment Variables.');
}
