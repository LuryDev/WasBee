// Telas de acesso: login, criação da própria senha (primeiro acesso) e troca de senha.
import { useState } from 'react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { Field, Modal } from './ui';

// Primeiro acesso: ainda não existe administrador. Cria pelo navegador, com o código da Vercel.
function FirstAdminForm() {
  const { setupFirstAdmin, auth } = useApp();
  const [form, setForm] = useState({ name: '', job_title: '', username: '', password: '', confirm: '', setup_code: '' });
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    if (form.password !== form.confirm) return setError('A confirmação não é igual à senha');
    try { await setupFirstAdmin(form); } catch (err) { setError(err.message); }
  };
  return (
    <form className="card card-pad welcome stack" onSubmit={submit}>
      <div className="brand-big"><img className="abelha" src="/marca/abelha.png" alt="" /><img className="nome" src="/marca/wasbee.png" alt="WasBee" /></div>
      <div>
        <h2>Primeiro acesso</h2>
        <p className="muted" style={{ marginBottom: 0 }}>Crie o seu acesso de administrador. Depois você cadastra a equipe em <b>Equipe</b>.</p>
      </div>
      {!auth.setupCodeSet && (
        <div className="card card-pad small" style={{ background: 'var(--color-warning-soft)' }}>
          Antes, crie a variável <code>SETUP_CODE</code> na Vercel (Settings → Environment Variables) com um código só seu e publique de novo (Deployments → Redeploy).
        </div>
      )}
      <Field label="Seu nome completo"><input type="text" required autoFocus value={form.name} onChange={set('name')} /></Field>
      <Field label="Cargo"><input type="text" placeholder="Ex.: Sócio" value={form.job_title} onChange={set('job_title')} /></Field>
      <Field label="Usuário" hint="Vazio = criado pelo nome (ex.: luiz.santos)">
        <input type="text" autoCapitalize="none" spellCheck="false" autoComplete="username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })} />
      </Field>
      <Field label="Senha" hint="Pelo menos 8 caracteres, com letras e números">
        <input type="password" autoComplete="new-password" required minLength={8} value={form.password} onChange={set('password')} />
      </Field>
      <Field label="Repita a senha"><input type="password" autoComplete="new-password" required value={form.confirm} onChange={set('confirm')} /></Field>
      <Field label="Código de configuração" hint="O valor de SETUP_CODE (ou CRON_SECRET) na Vercel">
        <input type="password" required value={form.setup_code} onChange={set('setup_code')} />
      </Field>
      {error && <div className="danger-text" role="alert">{error}</div>}
      <button className="btn primary" type="submit">Criar meu acesso</button>
    </form>
  );
}

export function LoginScreen() {
  const { login, auth } = useApp();
  const [form, setForm] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await login(form.username, form.password); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  if (!auth.configured) return <div className="center-screen"><FirstAdminForm /></div>;
  return (
    <div className="center-screen">
      <form className="card card-pad welcome stack" onSubmit={submit}>
        <div className="brand-big"><img className="abelha" src="/marca/abelha.png" alt="" /><img className="nome" src="/marca/wasbee.png" alt="WasBee" /></div>
        <p className="muted" style={{ margin: 0 }}>Sistema interno da equipe.</p>
        <Field label="Usuário">
          <input type="text" autoComplete="username" autoCapitalize="none" spellCheck="false" autoFocus required
            placeholder="ex.: manuela.britto" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
        </Field>
        <Field label="Senha">
          <input type="password" autoComplete="current-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </Field>
        {error && <div className="danger-text" role="alert">{error}</div>}
        <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Entrando...' : 'Entrar'}</button>
        <p className="small muted" style={{ margin: 0 }}>Esqueceu a senha? Peça para um administrador gerar uma nova em Equipe.</p>
      </form>
    </div>
  );
}

// Campos de troca de senha (usados no primeiro acesso e no "Trocar senha")
function PasswordForm({ id, firstAccess, onDone }) {
  const { refreshMe, toast } = useApp();
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    if (form.next !== form.confirm) return setError('A confirmação não é igual à nova senha');
    try {
      await api.post('/auth/password', { current_password: form.current, new_password: form.next });
      toast('Senha salva');
      await refreshMe();
      onDone?.();
    } catch (err) { setError(err.message); }
  };
  return (
    <form id={id} className="stack" onSubmit={submit}>
      <Field label={firstAccess ? 'Senha temporária (a que você recebeu)' : 'Senha atual'}>
        <input type="password" autoComplete="current-password" required autoFocus value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} />
      </Field>
      <Field label="Nova senha" hint="Pelo menos 8 caracteres, com letras e números">
        <input type="password" autoComplete="new-password" required minLength={8} value={form.next} onChange={(e) => setForm({ ...form, next: e.target.value })} />
      </Field>
      <Field label="Repita a nova senha">
        <input type="password" autoComplete="new-password" required value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} />
      </Field>
      {error && <div className="danger-text" role="alert">{error}</div>}
    </form>
  );
}

// Primeiro acesso (ou senha gerada pelo admin): obriga a criar a própria senha
export function FirstPasswordScreen() {
  const { member, logout } = useApp();
  return (
    <div className="center-screen">
      <div className="card card-pad welcome stack">
        <div className="brand-big"><img className="abelha" src="/marca/abelha.png" alt="" /><img className="nome" src="/marca/wasbee.png" alt="WasBee" /></div>
        <div>
          <h2>Olá, {member.name.split(' ')[0]}!</h2>
          <p className="muted" style={{ marginBottom: 0 }}>Antes de começar, crie a sua senha. Só você vai saber qual é.</p>
        </div>
        <PasswordForm id="first-pass" firstAccess />
        <button className="btn primary" type="submit" form="first-pass">Salvar e entrar</button>
        <button className="btn ghost" type="button" onClick={logout}>Sair</button>
      </div>
    </div>
  );
}

export function ChangePasswordModal({ onClose }) {
  return (
    <Modal title="Trocar senha" onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><button type="submit" form="change-pass" className="btn primary">Salvar</button></>}>
      <PasswordForm id="change-pass" onDone={onClose} />
      <p className="small muted">Ao trocar a senha, os outros navegadores onde você estava logado são desconectados.</p>
    </Modal>
  );
}
