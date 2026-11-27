// Telas de entrada: senha da equipe, primeiro cadastro e "Quem está usando?".
import { useState } from 'react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { Avatar, Field, Modal } from './ui';

export function GateScreen() {
  const { boot } = useApp();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    try { await api.post('/gate', { password }); setError(''); boot(); } catch (err) { setError(err.message); }
  };
  return (
    <div className="center-screen">
      <form className="card card-pad welcome stack" onSubmit={submit}>
        <div className="brand-big">Was<span>Bee</span></div>
        <p className="muted">Sistema interno. Digite a senha da equipe para entrar.</p>
        <Field label="Senha da equipe">
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
        </Field>
        {error && <div className="danger-text">{error}</div>}
        <button className="btn primary" type="submit">Entrar</button>
      </form>
    </div>
  );
}

// Primeiro uso: ainda não há ninguém cadastrado
export function WelcomeScreen() {
  const { loadMembers, setMember, toastError } = useApp();
  const [form, setForm] = useState({ name: '', job_title: '' });
  const submit = async (e) => {
    e.preventDefault();
    try {
      const m = await api.post('/members', form);
      await loadMembers();
      setMember(m.id);
    } catch (err) { toastError(err); }
  };
  return (
    <div className="center-screen">
      <form className="card card-pad welcome stack" onSubmit={submit}>
        <div className="brand-big">Was<span>Bee</span></div>
        <p className="muted">Bem-vindo! Cadastre a primeira pessoa da equipe. Os outros membros você adiciona depois em <b>Equipe</b>.</p>
        <Field label="Nome"><input type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></Field>
        <Field label="Cargo"><input type="text" required placeholder="Ex.: Sócio, Desenvolvedor, Designer" value={form.job_title} onChange={(e) => setForm({ ...form, job_title: e.target.value })} /></Field>
        <button className="btn primary" type="submit">Começar</button>
      </form>
    </div>
  );
}

// Aparece enquanto ninguém foi escolhido no seletor
export function MemberPicker() {
  const { activeMembers, setMember } = useApp();
  return (
    <Modal title="Quem está usando?" onClose={() => {}}>
      <p className="muted" style={{ marginTop: 0 }}>Escolha seu nome. Tudo que você fizer fica registrado com ele. Dá para trocar a qualquer momento no topo da tela.</p>
      <div className="member-grid">
        {activeMembers.map((m) => (
          <button key={m.id} type="button" className="member-tile" onClick={() => setMember(m.id)}>
            <Avatar name={m.name} color={m.avatar_color} size={44} />
            <strong>{m.name}</strong>
            <span className="small muted">{m.job_title}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
