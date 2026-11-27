// Equipe: cadastro de membros (nome e cargo). Ninguém é apagado: fica inativo para manter o histórico.
import { useState } from 'react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import Icon from '../components/Icon';
import { Avatar, Field, Modal } from '../components/ui';

export default function Team() {
  const { members, loadMembers, member: me, toast, toastError } = useApp();
  const [form, setForm] = useState(null);
  const save = async (e) => {
    e.preventDefault();
    try {
      const body = { name: form.name, job_title: form.job_title, email: form.email };
      if (form.id) await api.put(`/members/${form.id}`, body); else await api.post('/members', body);
      toast(form.id ? 'Membro atualizado' : 'Membro adicionado'); setForm(null); loadMembers();
    } catch (err) { toastError(err); }
  };
  const toggle = async (m) => {
    if (m.active && !window.confirm(`Desativar ${m.name}? A pessoa some do seletor, mas o histórico dela continua.`)) return;
    try { await api.put(`/members/${m.id}`, { active: !m.active }); loadMembers(); } catch (e) { toastError(e); }
  };
  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <h1>Equipe</h1>
        <div className="actions"><button type="button" className="btn primary" onClick={() => setForm({ name: '', job_title: '', email: '' })}><Icon name="plus" /> Adicionar membro</button></div>
      </div>
      <p className="muted" style={{ margin: 0 }}>Por enquanto não há login: cada pessoa escolhe seu nome em “Quem está usando” no topo. Todos podem ver e editar tudo.</p>
      <div className="card">
        <ul className="list">
          {members.map((m) => (
            <li key={m.id} className="list-item" style={{ opacity: m.active ? 1 : 0.55 }}>
              <Avatar name={m.name} color={m.avatar_color} size={38} />
              <div className="grow">
                <b>{m.name}</b> {me?.id === m.id && <span className="badge blue">você</span>} {!m.active && <span className="badge">inativo</span>}
                <div className="small muted">{m.job_title}{m.email ? ` · ${m.email}` : ''}</div>
              </div>
              <button type="button" className="btn sm" onClick={() => setForm({ ...m, email: m.email ?? '' })}><Icon name="edit" size={14} /> Editar</button>
              <button type="button" className="btn sm ghost" onClick={() => toggle(m)}>{m.active ? 'Desativar' : 'Reativar'}</button>
            </li>
          ))}
        </ul>
      </div>
      {form && (
        <Modal title={form.id ? 'Editar membro' : 'Novo membro'} onClose={() => setForm(null)}
          footer={<><button type="button" className="btn" onClick={() => setForm(null)}>Cancelar</button><button type="submit" form="member-form" className="btn primary">Salvar</button></>}>
          <form id="member-form" className="stack" onSubmit={save}>
            <Field label="Nome *"><input type="text" required autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Cargo *"><input type="text" required placeholder="Ex.: Desenvolvedor, Designer, Comercial" value={form.job_title} onChange={(e) => setForm({ ...form, job_title: e.target.value })} /></Field>
            <Field label="E-mail" hint="Opcional. Vai ser usado quando o login for criado."><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          </form>
        </Modal>
      )}
    </div>
  );
}
