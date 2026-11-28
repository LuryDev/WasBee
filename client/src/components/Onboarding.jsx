// Telas de acesso: login, criação da própria senha (primeiro acesso) e troca de senha.
import { useState } from 'react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { Field, Modal } from './ui';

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
  return (
    <div className="center-screen">
      <form className="card card-pad welcome stack" onSubmit={submit}>
        <div className="brand-big">Was<span>Bee</span></div>
        <p className="muted" style={{ margin: 0 }}>Sistema interno da equipe.</p>
        {!auth.configured && (
          <div className="card card-pad small" style={{ background: 'var(--color-warning-soft)' }}>
            Nenhum acesso criado ainda. No computador, na pasta do projeto, rode <code>npm run users:setup</code>.
          </div>
        )}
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
        <div className="brand-big">Was<span>Bee</span></div>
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
