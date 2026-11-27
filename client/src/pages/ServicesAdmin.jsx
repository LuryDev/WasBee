// Gerenciar serviços: criar novos (Design, Banco de dados...), renomear, definir responsável, desativar.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import Icon from '../components/Icon';
import { Field, Modal } from '../components/ui';

function ServiceForm({ service, onClose, onSaved }) {
  const { activeMembers, toast, toastError } = useApp();
  const [form, setForm] = useState({ name: '', description: '', owner_id: '', ...service });
  const submit = async (e) => {
    e.preventDefault();
    try {
      const body = { name: form.name, description: form.description, owner_id: form.owner_id };
      if (service?.id) await api.put(`/services/${service.id}`, body); else await api.post('/services', body);
      toast(service?.id ? 'Serviço atualizado' : 'Serviço criado (com página e canal de chat próprios)');
      onSaved();
    } catch (err) { toastError(err); }
  };
  return (
    <Modal title={service?.id ? 'Editar serviço' : 'Novo serviço'} onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><button type="submit" form="svc-form" className="btn primary">Salvar</button></>}>
      <form id="svc-form" className="stack" onSubmit={submit}>
        <Field label="Nome *"><input type="text" required autoFocus placeholder="Ex.: Design, Banco de dados" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Descrição"><input type="text" value={form.description ?? ''} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        <Field label="Responsável">
          <select value={form.owner_id ?? ''} onChange={(e) => setForm({ ...form, owner_id: e.target.value })}>
            <option value="">—</option>
            {activeMembers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </Field>
      </form>
    </Modal>
  );
}

export default function ServicesAdmin() {
  const { services, loadServices, serviceColor, toastError } = useApp();
  const [form, setForm] = useState(null);
  const toggle = async (s) => {
    if (s.active && !window.confirm(`Desativar "${s.name}"? Ele sai do menu e dos formulários, mas os projetos e o histórico continuam.`)) return;
    try { await api.put(`/services/${s.id}`, { active: !s.active }); loadServices(); } catch (e) { toastError(e); }
  };
  const missingOwner = services.filter((s) => s.active && !s.owner_id).length;
  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <h1>Serviços</h1>
        <div className="actions"><button type="button" className="btn primary" onClick={() => setForm({})}><Icon name="plus" /> Novo serviço</button></div>
      </div>
      {missingOwner > 0 && <div className="card card-pad" style={{ background: 'var(--color-warning-soft)' }}>{missingOwner} serviço(s) ainda sem responsável. Clique em editar para definir.</div>}
      <div className="card">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Serviço</th><th>Responsável</th><th className="right">Projetos ativos</th><th>Situação</th><th /></tr></thead>
            <tbody>
              {services.map((s) => (
                <tr key={s.id}>
                  <td><Link to={`/servicos/${s.slug}`} className="inline-field"><i className="dot" style={{ background: serviceColor(s.id) }} /><b>{s.name}</b></Link>{s.description && <div className="small muted">{s.description}</div>}</td>
                  <td>{s.owner_name ?? <span className="badge yellow">Sem responsável</span>}</td>
                  <td className="right num">{s.active_projects}</td>
                  <td><span className={`badge ${s.active ? 'green' : ''}`}>{s.active ? 'Ativo' : 'Inativo'}</span></td>
                  <td className="actions">
                    <button type="button" className="btn sm" onClick={() => setForm({ service: s })}><Icon name="edit" size={14} /> Editar</button>
                    <button type="button" className="btn sm ghost" onClick={() => toggle(s)}>{s.active ? 'Desativar' : 'Reativar'}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {form && <ServiceForm {...form} onClose={() => setForm(null)} onSaved={() => { setForm(null); loadServices(); }} />}
    </div>
  );
}
