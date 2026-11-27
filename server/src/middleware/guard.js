// "Quem está usando": o navegador manda o id do membro no cabeçalho X-Member-Id.
// Hoje isso só serve para registrar AUTORIA (não é segurança).
//
// >>> QUANDO O LOGIN CHEGAR: troque a leitura do cabeçalho por validar um token/sessão e
//     preencher req.member com o usuário autenticado. O resto do código (auditoria, autoria
//     em created_by, chat) já usa apenas req.member e não precisa mudar.
import { one } from '../config/db.js';
import { asyncHandler, HttpError } from '../utils/http.js';

export const currentMember = asyncHandler(async (req, res, next) => {
  req.member = null;
  const id = Number(req.get('X-Member-Id'));
  if (Number.isInteger(id) && id > 0) {
    req.member = await one('SELECT id, name, job_title, access_role FROM team_members WHERE id = $1 AND active', [id]);
  }
  next();
});

// Ponto único de permissões. Hoje todos podem tudo; com login, aplique regras aqui
// (ex.: access_role === 'viewer' só pode GET; 'member' não pode apagar financeiro).
export function canAccess(member, method, path) { // eslint-disable-line no-unused-vars
  return true;
}

// Toda escrita exige saber quem está agindo (exceto cadastrar membros, para o primeiro uso).
export function guardWrites(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.path.startsWith('/members')) return next();
  if (!req.member) {
    return next(new HttpError(400, 'Escolha quem está usando o sistema (no topo da tela) antes de salvar.'));
  }
  if (!canAccess(req.member, req.method, req.path)) return next(new HttpError(403, 'Sem permissão para esta ação.'));
  next();
}
