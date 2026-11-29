// Cliente HTTP da API. O login fica num cookie seguro (o navegador envia sozinho).
// Toda alteração leva o cabeçalho X-WasBee: proteção contra sites de fora agindo em nome de quem está logado.
const APP_HEADER = { 'X-WasBee': '1' };

async function request(method, url, body, { fundo = false } = {}) {
  const isForm = body instanceof FormData;
  const headers = method === 'GET' ? {} : { ...APP_HEADER };
  // Atualizações automáticas (de minuto em minuto) não contam como "pessoa usando o sistema"
  if (fundo) headers['X-WasBee-Fundo'] = '1';
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  const res = await fetch(`/api${url}`, {
    method, headers, credentials: 'same-origin',
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Sessão expirou ou foi encerrada: volta para a tela de login
    if (res.status === 401 && !url.startsWith('/auth/')) window.dispatchEvent(new Event('wasbee:logout'));
    throw new Error(data.error || `Erro ${res.status}`);
  }
  return data;
}

export const api = {
  get: (url, opts) => request('GET', url, undefined, opts),
  post: (url, body = {}) => request('POST', url, body),
  put: (url, body = {}) => request('PUT', url, body),
  patch: (url, body = {}) => request('PATCH', url, body),
  del: (url) => request('DELETE', url),
  // Envia arquivos e depois registra no projeto/cliente/chat (veja uploadFile abaixo)
  upload: async (url, files, fields = {}) => {
    const uploaded = [];
    for (const f of [...files]) uploaded.push(await uploadFile(f));
    return request('POST', url, { ...fields, files: uploaded });
  },
};

/**
 * Envio de um arquivo em 2 passos:
 *  1) pede à API um link de envio (ela confere tipo e tamanho);
 *  2) envia o arquivo para esse link. Na Vercel o link é do Supabase Storage,
 *     então o arquivo vai direto para lá (a Vercel aceita no máximo 4,5 MB por chamada).
 * Devolve os dados para registrar o anexo.
 */
async function uploadFile(file) {
  const target = await request('POST', '/attachments/uploads/sign', {
    file_name: file.name, size_bytes: file.size, mime_type: file.type,
  });
  let res;
  if (target.driver === 'supabase') {
    const fd = new FormData();
    fd.append('cacheControl', '3600');
    fd.append('', file); // mesmo formato da biblioteca oficial do Supabase
    res = await fetch(target.upload_url, { method: 'PUT', headers: { 'x-upsert': 'false' }, body: fd });
  } else {
    res = await fetch(target.upload_url, {
      method: 'PUT', credentials: 'same-origin', body: file,
      headers: { 'Content-Type': file.type || 'application/octet-stream', ...APP_HEADER },
    });
  }
  if (!res.ok) throw new Error(`Não foi possível enviar "${file.name}". Tente de novo.`);
  return { storage_key: target.storage_key, file_name: file.name, mime_type: file.type || null, size_bytes: file.size };
}

export const fileUrl = (id, inline = false) => `/api/attachments/${id}/download${inline ? '?inline=1' : ''}`;
