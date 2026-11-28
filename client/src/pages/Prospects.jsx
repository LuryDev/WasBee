// Prospecção: empresas que a WasBee contatou e o status de cada uma.
// Quando o serviço é aceito, um botão adiciona a empresa direto na aba Clientes.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { useFetch } from '../hooks/useFetch';
import Icon from '../components/Icon';
import { Empty, Field, Loading, Modal, Tabs } from '../components/ui';
import { brDate, PROSPECT_STATUS, PROSPECT_TONE, qs, today } from '../utils/format';

const CHANNELS = ['WhatsApp', 'Instagram', 'E-mail', 'Ligação', 'Pessoalmente', 'Indicação'];

export default function Prospects() {
  const { canEdit, toast, toastError } = useApp();
  const navigate = useNavigate();
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(null);   // {} = nova empresa
  const [busyId, setBusyId] = useState(null);
  const { data, loading, reload } = useFetch(`/prospects${qs({ q, status })}`);
  const counts = data?.counts ?? {};
  const total = Object.values(counts).reduce((s, n) => s + n, 0);

  const changeStatus = async (p, next) => {
    setBusyId(p.id);
    try {
      await api.put(`/prospects/${p.id}`, { status: next });
      if (next === 'accepted' && !p.client_id) toast(`Serviço aceito! Agora você pode adicionar "${p.company}" aos clientes.`);
      else toast('Status atualizado');
      await reload();
    } catch (err) { toastError(err); } finally { setBusyId(null); }
  };

  const toClient = async (p) => {
    setBusyId(p.id);
    try {
      const { client, created } = await api.post(`/prospects/${p.id}/cliente`, {});
      toast(created ? `"${p.company}" foi adicionada aos clientes` : 'Esta empresa já está em Clientes');
      navigate(`/clientes/${client.id}`);
    } catch (err) { toastError(err); setBusyId(null); }
  };

  const tabs = [
    ['', `Todas (${total})`],
    ...Object.entries(PROSPECT_STATUS).map(([k, v]) => [k, `${v} (${counts[k] ?? 0})`]),
  ];

  return (
    <div>
      <div className="page-head">
        <h1>Prospecção</h1>
        {canEdit && <div className="actions"><button type="button" className="btn primary" onClick={() => setEditing({})}><Icon name="plus" /> Nova empresa</button></div>}
      </div>

      <Tabs tabs={tabs} value={status} onChange={setStatus} />
      <div className="filters"><input type="search" placeholder="Buscar por empresa, contato, telefone ou Instagram" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 420 }} /></div>

      <div className="card">
        {loading && !data ? <Loading /> : !data?.items.length ? (
          <Empty>{total ? 'Nenhuma empresa com esse filtro.' : 'Nenhuma empresa ainda. Cadastre as empresas que vocês contataram para acompanhar as respostas.'}</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Empresa</th><th className="col-opc">Contato</th><th className="col-opc">Serviço oferecido</th><th className="col-opc">Contatada em</th><th>Status</th><th /></tr></thead>
              <tbody>
                {data.items.map((p) => (
                  <tr key={p.id} className={canEdit ? 'clickable' : ''} onClick={() => canEdit && setEditing(p)}>
                    <td><b>{p.company}</b>{p.contact_name && <div className="small muted">{p.contact_name}</div>}<div className="small muted so-mobile">{p.phone ?? p.instagram ?? ''}</div></td>
                    <td className="col-opc">
                      {p.phone ?? ''}{p.email && <div className="small muted">{p.email}</div>}
                      {p.instagram && <div className="small muted">{p.instagram}</div>}
                      {!p.phone && !p.email && !p.instagram && '—'}
                    </td>
                    <td className="col-opc">{p.service_name ?? '—'}</td>
                    <td className="nowrap col-opc">{brDate(p.contacted_on)}<div className="small muted">{[p.channel, p.contacted_by_name].filter(Boolean).join(' · ')}</div></td>
                    <td onClick={(e) => e.stopPropagation()}>
                      {canEdit ? (
                        <select className={`status-select ${PROSPECT_TONE[p.status]}`} value={p.status} disabled={busyId === p.id}
                          aria-label={`Status de ${p.company}`} onChange={(e) => changeStatus(p, e.target.value)}>
                          {Object.entries(PROSPECT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                      ) : <span className={`badge ${PROSPECT_TONE[p.status]}`}>{PROSPECT_STATUS[p.status]}</span>}
                    </td>
                    <td className="right nowrap" onClick={(e) => e.stopPropagation()}>
                      {p.client_id ? (
                        <Link className="btn sm" to={`/clientes/${p.client_id}`}><Icon name="users" size={15} /> Ver cliente</Link>
                      ) : p.status === 'accepted' && canEdit ? (
                        <button type="button" className="btn sm primary" disabled={busyId === p.id} onClick={() => toClient(p)}>
                          <Icon name="plus" size={15} /> Adicionar aos clientes
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing && (
        <ProspectForm prospect={editing} onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); reload(); }} onDeleted={() => { setEditing(null); reload(); }} />
      )}
    </div>
  );
}

function ProspectForm({ prospect, onClose, onSaved, onDeleted }) {
  const { activeServices, activeMembers, member, toast, toastError } = useApp();
  const [form, setForm] = useState({
    company: '', contact_name: '', phone: '', email: '', instagram: '', service_id: '', channel: 'WhatsApp',
    contacted_on: today(), contacted_by: member?.id ?? '', status: 'waiting', notes: '',
    ...Object.fromEntries(Object.entries(prospect).map(([k, v]) => [k, v ?? ''])),
  });
  const [busy, setBusy] = useState(false);
  const bind = (k) => ({ value: form[k] ?? '', onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });
  if (form.contacted_on) form.contacted_on = String(form.contacted_on).slice(0, 10);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const fields = ['company', 'contact_name', 'phone', 'email', 'instagram', 'service_id', 'channel', 'contacted_on', 'contacted_by', 'status', 'notes'];
      const body = Object.fromEntries(fields.map((k) => [k, form[k]]));
      if (prospect.id) await api.put(`/prospects/${prospect.id}`, body); else await api.post('/prospects', body);
      toast(prospect.id ? 'Empresa atualizada' : 'Empresa cadastrada');
      onSaved();
    } catch (err) { toastError(err); } finally { setBusy(false); }
  };

  const remove = async () => {
    if (!window.confirm(`Excluir "${prospect.company}" da prospecção?${prospect.client_id ? ' O cadastro em Clientes continua.' : ''}`)) return;
    try { await api.del(`/prospects/${prospect.id}`); toast('Empresa excluída'); onDeleted(); } catch (err) { toastError(err); }
  };

  return (
    <Modal title={prospect.id ? 'Editar empresa' : 'Nova empresa'} onClose={onClose} footer={(
      <>
        {prospect.id && <button type="button" className="btn danger" style={{ marginRight: 'auto' }} onClick={remove}><Icon name="trash" /> Excluir</button>}
        <button type="button" className="btn" onClick={onClose}>Cancelar</button>
        <button type="submit" form="prospect-form" className="btn primary" disabled={busy}>{busy ? 'Salvando...' : 'Salvar'}</button>
      </>
    )}>
      <form id="prospect-form" className="form-grid" onSubmit={submit}>
        <Field label="Empresa *" full><input type="text" required autoFocus {...bind('company')} placeholder="Ex.: Floricultura Mílla" /></Field>
        <Field label="Pessoa de contato"><input type="text" {...bind('contact_name')} /></Field>
        <Field label="Telefone / WhatsApp"><input type="tel" {...bind('phone')} /></Field>
        <Field label="E-mail"><input type="email" {...bind('email')} /></Field>
        <Field label="Instagram ou site"><input type="text" {...bind('instagram')} placeholder="@empresa" /></Field>
        <Field label="Serviço oferecido">
          <select {...bind('service_id')}>
            <option value="">—</option>
            {activeServices.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Como foi o contato">
          <input type="text" list="prospect-channels" {...bind('channel')} />
          <datalist id="prospect-channels">{CHANNELS.map((c) => <option key={c} value={c} />)}</datalist>
        </Field>
        <Field label="Data do contato"><input type="date" {...bind('contacted_on')} /></Field>
        <Field label="Quem fez o contato">
          <select {...bind('contacted_by')}>
            <option value="">—</option>
            {activeMembers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </Field>
        <Field label="Status" full>
          <div className="status-choices" role="radiogroup" aria-label="Status">
            {Object.entries(PROSPECT_STATUS).map(([k, v]) => (
              <label key={k} className={`status-choice ${PROSPECT_TONE[k]} ${form.status === k ? 'on' : ''}`}>
                <input type="radio" name="status" value={k} checked={form.status === k} onChange={() => setForm((f) => ({ ...f, status: k }))} /> {v}
              </label>
            ))}
          </div>
        </Field>
        <Field label="Observações" full hint="O que foi conversado, próximos passos, valor comentado..."><textarea {...bind('notes')} /></Field>
      </form>
    </Modal>
  );
}
