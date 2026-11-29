// Equipe e acessos. Todos veem a lista; administradores criam acessos, geram senhas e mudam perfis.
import { useState } from 'react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import Icon from '../components/Icon';
import { Avatar, Field, Modal } from '../components/ui';
import { brDateTime, tempoAtras } from '../utils/format';

const ROLES = {
  admin: ['Administrador', 'Tudo, inclusive criar acessos e gerar senhas'],
  member: ['Membro', 'Vê e edita tudo, menos a gestão da equipe'],
  viewer: ['Somente leitura', 'Só visualiza (lê o chat, mas não envia)'],
};
const ROLE_TONE = { admin: 'blue', member: '', viewer: 'yellow' };

// Mostra usuário + senha temporária (só aparece uma vez) e uma mensagem pronta para enviar
function CredentialsModal({ creds, onClose }) {
  const { toast } = useApp();
  // No computador (localhost) o endereço não serve para os outros: pede o link da Vercel
  const local = /localhost|127\.0\.0\.1/.test(window.location.hostname);
  const address = local ? '[cole aqui o link do sistema na Vercel]' : window.location.origin;
  const message = `Oi, ${creds.name.split(' ')[0]}! Seu acesso ao sistema da WasBee:\n\n`
    + `Endereço: ${address}\nUsuário: ${creds.username}\nSenha inicial: ${creds.temp_password}\n\n`
    + 'No primeiro acesso o sistema vai pedir para você criar a sua própria senha.';
  const copy = async () => {
    try { await navigator.clipboard.writeText(message); toast('Mensagem copiada'); } catch { toast('Selecione o texto e copie manualmente', 'error'); }
  };
  return (
    <Modal title="Acesso criado" onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Fechar</button><button type="button" className="btn primary" onClick={copy}>Copiar mensagem</button></>}>
      <div className="stack">
        <p style={{ margin: 0 }}>Envie estes dados para <b>{creds.name}</b> (WhatsApp ou pessoalmente).</p>
        <div className="credentials">{message}</div>
        <p className="small danger-text" style={{ margin: 0 }}>⚠ Anote antes de fechar. Se perder, defina outra em “Nova senha”.</p>
      </div>
    </Modal>
  );
}

// Nova senha inicial para uma pessoa (escolhida pelo admin ou gerada)
function ResetModal({ member, onClose, onConfirm }) {
  const [password, setPassword] = useState('');
  return (
    <Modal title={`Nova senha para ${member.name}`} onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><button type="button" className="btn primary" onClick={() => onConfirm(member, password)}>Definir senha</button></>}>
      <div className="stack">
        <Field label="Senha inicial" hint="Vazio = o sistema gera uma. A pessoa cria a própria senha no próximo acesso.">
          <input type="text" autoComplete="off" spellCheck="false" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <p className="small muted" style={{ margin: 0 }}>A senha atual deixa de funcionar e a pessoa sai de todos os navegadores.</p>
      </div>
    </Modal>
  );
}

function MemberForm({ initial, onClose, onSaved }) {
  const { toastError } = useApp();
  const [form, setForm] = useState({ name: '', job_title: '', email: '', username: '', access_role: 'member', initial_password: '', ...initial });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    try {
      const body = { name: form.name, job_title: form.job_title, email: form.email, username: form.username, access_role: form.access_role };
      const saved = form.id ? await api.put(`/members/${form.id}`, body) : await api.post('/members', { ...body, initial_password: form.initial_password });
      onSaved(saved);
    } catch (err) { toastError(err); }
  };
  return (
    <Modal title={form.id ? 'Editar membro' : 'Novo membro'} onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><button type="submit" form="member-form" className="btn primary">{form.id ? 'Salvar' : 'Criar acesso'}</button></>}>
      <form id="member-form" className="form-grid" onSubmit={submit}>
        <Field label="Nome *" full><input type="text" required autoFocus value={form.name} onChange={set('name')} /></Field>
        <Field label="Cargo *"><input type="text" required placeholder="Ex.: Desenvolvedora, Designer" value={form.job_title} onChange={set('job_title')} /></Field>
        <Field label="Usuário de login" hint={form.id ? undefined : 'Vazio = criado pelo nome (ex.: manuela.britto)'}>
          <input type="text" autoCapitalize="none" spellCheck="false" value={form.username ?? ''} onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })} />
        </Field>
        <Field label="E-mail" hint="Opcional. Também serve para entrar no lugar do usuário."><input type="email" value={form.email ?? ''} onChange={set('email')} /></Field>
        <Field label="Perfil" hint={ROLES[form.access_role][1]}>
          <select value={form.access_role} onChange={set('access_role')}>
            {Object.entries(ROLES).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </Field>
        {!form.id && (
          <Field label="Senha inicial" full hint="Vazio = o sistema gera uma. Pode usar a mesma para todos (ex.: WasBee2026): no primeiro acesso cada pessoa cria a sua.">
            <input type="text" autoComplete="off" spellCheck="false" value={form.initial_password} onChange={set('initial_password')} />
          </Field>
        )}
      </form>
    </Modal>
  );
}

// "Online agora" ou "visto por último há 2 h" (passe o mouse para ver data e hora)
function Visto({ m, p }) {
  const visto = p?.last_seen_at ?? m.last_seen_at;
  const seg = p?.seen_seconds_ago ?? m.seen_seconds_ago;
  if (m.active && (p?.online ?? m.online)) return <span className="online-text">● Online agora</span>;
  if (!visto) return <span>nunca usou o sistema</span>;
  return <span title={brDateTime(visto)}>visto por último {tempoAtras(seg, visto)}</span>;
}

export default function Team() {
  const { members, loadMembers, member: me, isAdmin, toast, toastError, presence } = useApp();
  const [form, setForm] = useState(null);
  const [creds, setCreds] = useState(null);

  const [resetting, setResetting] = useState(null);
  const resetPassword = async (m, password) => {
    try { setCreds(await api.post(`/members/${m.id}/reset-password`, { password })); setResetting(null); loadMembers(); } catch (e) { toastError(e); }
  };
  const toggle = async (m) => {
    if (m.active && !window.confirm(`Desativar ${m.name}? O acesso dela é cortado na hora, mas o histórico continua.`)) return;
    try { await api.put(`/members/${m.id}`, { active: !m.active }); toast(m.active ? 'Acesso desativado' : 'Reativado'); loadMembers(); } catch (e) { toastError(e); }
  };

  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <h1>Equipe</h1>
        {isAdmin && <div className="actions"><button type="button" className="btn primary" onClick={() => setForm({})}><Icon name="plus" /> Adicionar membro</button></div>}
      </div>
      <p className="muted" style={{ margin: 0 }}>
        Cada pessoa entra com o próprio usuário e senha. {isAdmin ? 'Como administrador, você cria acessos e gera novas senhas quando alguém esquecer.' : 'Esqueceu a senha? Peça para um administrador gerar uma nova.'}
      </p>
      <div className="card">
        <ul className="list">
          {members.map((m) => (
            <li key={m.id} className="list-item" style={{ opacity: m.active ? 1 : 0.55, flexWrap: 'wrap' }}>
              <Avatar name={m.name} color={m.avatar_color} size={38} online={m.active && !!presence[m.id]?.online} />
              <div className="grow">
                <b>{m.name}</b> {me?.id === m.id && <span className="badge blue">você</span>}{' '}
                <span className={`badge ${ROLE_TONE[m.access_role]}`}>{ROLES[m.access_role][0]}</span>{' '}
                {!m.active && <span className="badge">inativo</span>}
                <div className="small muted">
                  {m.job_title}{m.username ? ` · usuário: ${m.username}` : ''}{m.email ? ` · ${m.email}` : ''}
                </div>
                <div className="small muted">
                  {!m.has_access ? <span className="badge yellow">sem acesso</span>
                    : m.must_change_password ? <span className="badge yellow">aguardando primeiro acesso</span>
                      : <Visto m={m} p={presence[m.id]} />}
                </div>
              </div>
              {isAdmin && (
                <div className="inline">
                  <button type="button" className="btn sm" onClick={() => setForm({ ...m })}><Icon name="edit" size={14} /> Editar</button>
                  {me?.id !== m.id && m.active && (
                    <button type="button" className="btn sm" onClick={() => setResetting(m)}>{m.has_access ? 'Nova senha' : 'Criar acesso'}</button>
                  )}
                  {me?.id !== m.id && <button type="button" className="btn sm ghost" onClick={() => toggle(m)}>{m.active ? 'Desativar' : 'Reativar'}</button>}
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
      {form && (
        <MemberForm initial={form} onClose={() => setForm(null)} onSaved={(saved) => {
          setForm(null);
          loadMembers();
          if (saved.temp_password) setCreds(saved); else toast('Membro atualizado');
        }} />
      )}
      {creds && <CredentialsModal creds={creds} onClose={() => setCreds(null)} />}
      {resetting && <ResetModal member={resetting} onClose={() => setResetting(null)} onConfirm={resetPassword} />}
    </div>
  );
}
