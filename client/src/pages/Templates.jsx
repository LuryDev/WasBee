// Modelos de orçamento e contrato. Use {{variáveis}} que são preenchidas com os dados do projeto.
import { useRef, useState } from 'react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { useFetch } from '../hooks/useFetch';
import Icon from '../components/Icon';
import { Empty, Field, Loading, Modal } from '../components/ui';
import { brDateTime, DOC_KIND } from '../utils/format';

function TemplateForm({ template, onClose, onSaved }) {
  const { activeServices, toast, toastError } = useApp();
  const { data: vars } = useFetch('/documents/variables');
  const [form, setForm] = useState({ kind: 'quote', name: '', service_id: '', body: '', ...template });
  const area = useRef(null);
  const insert = (key) => {
    const el = area.current;
    const tag = `{{${key}}}`;
    const start = el.selectionStart ?? form.body.length;
    const body = form.body.slice(0, start) + tag + form.body.slice(el.selectionEnd ?? start);
    setForm({ ...form, body });
    setTimeout(() => { el.focus(); el.selectionStart = el.selectionEnd = start + tag.length; }, 0);
  };
  const submit = async (e) => {
    e.preventDefault();
    try {
      const body = { kind: form.kind, name: form.name, service_id: form.service_id, body: form.body };
      if (template?.id) await api.put(`/documents/templates/${template.id}`, body); else await api.post('/documents/templates', body);
      toast('Modelo salvo'); onSaved();
    } catch (err) { toastError(err); }
  };
  return (
    <Modal wide title={template?.id ? 'Editar modelo' : 'Novo modelo'} onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><button type="submit" form="tpl-form" className="btn primary">Salvar</button></>}>
      <form id="tpl-form" className="form-grid" onSubmit={submit}>
        <Field label="Tipo">
          <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            {Object.entries(DOC_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Serviço" hint="Vazio = vale para todos">
          <select value={form.service_id ?? ''} onChange={(e) => setForm({ ...form, service_id: e.target.value })}>
            <option value="">Todos os serviços</option>
            {activeServices.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Nome do modelo *" full><input type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <div className="full">
          <div className="small muted" style={{ marginBottom: 6 }}>Clique para inserir uma variável no texto:</div>
          <div className="inline">
            {Object.entries(vars ?? {}).map(([k, label]) => <button key={k} type="button" className="var-chip" title={label} onClick={() => insert(k)}>{`{{${k}}}`}</button>)}
          </div>
        </div>
        <Field label="Texto *" full><textarea ref={area} required className="doc-editor" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></Field>
      </form>
    </Modal>
  );
}

export default function Templates() {
  const { toastError } = useApp();
  const { data, loading, reload } = useFetch('/documents/templates?all=1');
  const [form, setForm] = useState(null);
  const remove = async (t) => {
    if (!window.confirm(`Excluir o modelo "${t.name}"? Documentos já gerados não são afetados.`)) return;
    try { await api.del(`/documents/templates/${t.id}`); reload(); } catch (e) { toastError(e); }
  };
  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <h1>Modelos de orçamento e contrato</h1>
        <div className="actions"><button type="button" className="btn primary" onClick={() => setForm({})}><Icon name="plus" /> Novo modelo</button></div>
      </div>
      <p className="muted" style={{ margin: 0 }}>Gere um documento a partir de um modelo na página do projeto (aba Documentos). Os contratos são só ponto de partida: peça para um advogado revisar antes de usar com clientes.</p>
      <div className="card">
        {loading && !data ? <Loading /> : !data?.length ? <Empty>Nenhum modelo.</Empty> : (
          <ul className="list">
            {data.map((t) => (
              <li key={t.id} className="list-item">
                <span className={`badge ${t.kind === 'contract' ? 'blue' : ''}`}>{DOC_KIND[t.kind]}</span>
                <div className="grow"><b>{t.name}</b><div className="small muted">{t.service_name ?? 'Todos os serviços'} · atualizado {brDateTime(t.updated_at)}</div></div>
                <button type="button" className="btn sm" onClick={() => setForm({ template: t })}><Icon name="edit" size={14} /> Editar</button>
                <button type="button" className="btn sm ghost icon danger" onClick={() => remove(t)} title="Excluir"><Icon name="trash" size={15} /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {form && <TemplateForm {...form} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); }} />}
    </div>
  );
}
