// npm run users:setup -- "Nome Completo" "Outro Nome" ...
// npm run users:setup -- --senha=SenhaInicial2026 "Nome Completo" ...   (mesma senha inicial para todos)
//
// 1) Aplica as atualizações do banco (login).
// 2) Se ainda não existe administrador com senha, pergunta quem é você e cria a SUA senha.
// 3) Para cada nome passado, cria a pessoa (se não existir) com usuário e SENHA TEMPORÁRIA.
//    Quem já tem acesso não é alterado.
// As senhas temporárias aparecem só aqui: repasse para cada pessoa. No primeiro login ela cria a própria senha.
import readline from 'node:readline';
import { stdin, stdout } from 'node:process';
import { pool } from '../src/config/db.js';
import { runMigrations } from './migrate.js';
import {
  hashPassword, tempPassword, uniqueUsername, usernameFromName, validateNewPassword, USERNAME_PATTERN,
} from '../src/utils/password.js';
import { AVATAR_COLORS } from '../src/utils/constants.js';

// Fila de linhas digitadas: funciona tanto digitando quanto colando várias respostas de uma vez
const rl = readline.createInterface({ input: stdin, terminal: false });
const lines = [];
const waiting = [];
let closed = false;
rl.on('line', (l) => (waiting.length ? waiting.shift().resolve(l) : lines.push(l)));
rl.on('close', () => { closed = true; while (waiting.length) waiting.shift().reject(new Error('Entrada encerrada antes de terminar as perguntas.')); });
const nextLine = () => (lines.length ? Promise.resolve(lines.shift())
  : closed ? Promise.reject(new Error('Entrada encerrada antes de terminar as perguntas.'))
    : new Promise((resolve, reject) => waiting.push({ resolve, reject })));
const plain = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

async function ask(question, fallback = '') {
  stdout.write(question);
  const answer = (await nextLine()).trim();
  if (!stdin.isTTY) stdout.write('\n'); // quando as respostas vêm coladas, quebra a linha para ficar legível
  return answer || fallback;
}

async function setupAdmin() {
  const admin = (await pool.query(
    `SELECT name, username FROM team_members WHERE active AND access_role = 'admin' AND password_hash IS NOT NULL LIMIT 1`)).rows[0];
  if (admin) {
    console.log(`\nAdministrador já configurado: ${admin.name} (usuário: ${admin.username}).`);
    return;
  }
  const members = (await pool.query('SELECT id, name, job_title FROM team_members WHERE active ORDER BY id')).rows;
  console.log('\n=== Seu acesso de administrador ===');
  let me;
  if (members.length) {
    members.forEach((m, i) => console.log(`  ${i + 1}) ${m.name} — ${m.job_title}`));
    console.log('  0) Não estou na lista (cadastrar agora)');
    const n = Number(await ask('Quem é você? Digite o número: '));
    me = members[n - 1];
  }
  if (!me) {
    const name = await ask('Seu nome completo: ');
    const job = await ask('Seu cargo: ', 'Administrador');
    me = (await pool.query(
      `INSERT INTO team_members (name, job_title, avatar_color, access_role) VALUES ($1, $2, $3, 'admin') RETURNING id, name`,
      [name, job, AVATAR_COLORS[0]])).rows[0];
  }
  const suggested = await uniqueUsername(pool, usernameFromName(me.name), me.id);
  let username;
  for (;;) {
    username = (await ask(`Seu usuário de login [${suggested}]: `, suggested)).toLowerCase();
    if (!USERNAME_PATTERN.test(username)) { console.log('  Use letras minúsculas, números e ponto (ex.: luiz.santos).'); continue; }
    if ((await uniqueUsername(pool, username, me.id)) !== username) { console.log('  Esse usuário já existe.'); continue; }
    break;
  }
  let password;
  for (;;) {
    console.log('(A senha aparece enquanto você digita. Depois, rode "clear" para limpar a tela.)');
    password = await ask('Crie sua senha (mín. 8 caracteres, letras e números): ');
    try { validateNewPassword(password); } catch (e) { console.log(`  ${e.message}`); continue; }
    if ((await ask('Repita a senha: ')) !== password) { console.log('  As senhas não conferem.'); continue; }
    break;
  }
  await pool.query(
    `UPDATE team_members SET username = $1, password_hash = $2, access_role = 'admin', must_change_password = FALSE,
       failed_logins = 0, locked_until = NULL WHERE id = $3`, [username, await hashPassword(password), me.id]);
  console.log(`✔ Pronto, ${me.name}: você é administrador (usuário: ${username}).`);
}

async function setupPeople(names, fixedPassword) {
  if (!names.length) return [];
  const all = (await pool.query('SELECT id, name, username, password_hash, active, must_change_password FROM team_members')).rows;
  const { rows: [{ n: count }] } = await pool.query('SELECT COUNT(*)::int AS n FROM team_members');
  const out = [];
  let i = count;
  for (const name of names.map((s) => s.trim()).filter(Boolean)) {
    const found = all.find((m) => plain(m.name) === plain(name));
    // Já criou a própria senha: nunca é alterado. Ainda não entrou: recebe a senha inicial nova.
    if (found?.password_hash && found.active && !(fixedPassword && found.must_change_password)) {
      out.push({ name: found.name, username: found.username, password: '(já tinha acesso — não alterado)' });
      continue;
    }
    const temp = fixedPassword ?? tempPassword();
    const hash = await hashPassword(temp);
    let username;
    if (found) {
      username = found.username ?? await uniqueUsername(pool, usernameFromName(found.name), found.id);
      await pool.query(
        `UPDATE team_members SET username = $1, password_hash = $2, must_change_password = TRUE, active = TRUE,
           failed_logins = 0, locked_until = NULL WHERE id = $3`, [username, hash, found.id]);
    } else {
      username = await uniqueUsername(pool, usernameFromName(name));
      await pool.query(
        `INSERT INTO team_members (name, job_title, avatar_color, username, password_hash, must_change_password, access_role)
         VALUES ($1, 'A definir', $2, $3, $4, TRUE, 'member')`,
        [name, AVATAR_COLORS[i % AVATAR_COLORS.length], username, hash]);
      i += 1;
    }
    out.push({ name: found?.name ?? name, username, password: temp, isNew: !found });
  }
  return out;
}

try {
  await runMigrations(pool);
  await setupAdmin();
  // --senha=XXXX (ou --senha XXXX): mesma senha inicial para todos; cada um troca no primeiro acesso
  const args = process.argv.slice(2);
  let fixed = null;
  const names = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i].startsWith('--senha=')) fixed = args[i].slice(8);
    else if (args[i] === '--senha') { fixed = args[i + 1]; i += 1; } else names.push(args[i]);
  }
  if (fixed !== null) validateNewPassword(fixed);
  const created = await setupPeople(names, fixed);
  if (created.length) {
    console.log('\n=== Acessos da equipe ===  (as senhas temporárias só aparecem AGORA)');
    for (const c of created) console.log(`  ${c.name.padEnd(22)} usuário: ${c.username.padEnd(18)} senha temporária: ${c.password}`);
    if (created.some((c) => !c.password.startsWith('('))) {
      console.log('\nCada pessoa entra com o usuário e a senha temporária e cria a própria senha no primeiro acesso.');
    }
    if (created.some((c) => c.isNew)) console.log('Quem foi criado agora está com o cargo "A definir": ajuste em Equipe.');
  }
  console.log('\nPara criar outros acessos ou gerar uma nova senha depois, use a tela Equipe (como administrador).');
} catch (err) {
  console.error('\nErro:', err.message);
  process.exitCode = 1;
} finally {
  rl.close();
  await pool.end();
}
