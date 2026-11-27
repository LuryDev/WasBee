// Último elo: transforma qualquer erro em JSON { error: "mensagem" } em português.
import { HttpError } from '../utils/http.js';
import { env } from '../config/env.js';

export function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  let status = 500;
  let message = 'Erro interno do servidor';

  if (err instanceof HttpError) {
    status = err.status;
    message = err.message;
  } else if (err?.type === 'entity.too.large') {
    status = 413;
    message = `Arquivo maior que ${env.maxUploadMb} MB`;
  } else if (err?.type === 'entity.parse.failed') {
    status = 400;
    message = 'JSON inválido';
  } else if (err?.code === '23505') {
    status = 409;
    message = 'Já existe um registro com esse valor.';
  } else if (err?.code === '23503') {
    status = 409;
    message = /still referenced/i.test(err.detail || '')
      ? 'Não é possível excluir: este registro está sendo usado em outros dados (ex.: projetos).'
      : 'Referência inválida: o item escolhido não existe mais.';
  } else if (err?.code === '23514' || err?.code === '22P02' || err?.code === '23502') {
    status = 400;
    message = 'Algum valor informado é inválido.';
  }

  if (status >= 500) console.error(err);
  res.status(status).json({ error: message });
}
