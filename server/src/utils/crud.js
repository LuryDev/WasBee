// Montadores de INSERT/UPDATE a partir de objetos já validados.
// Nomes de tabela/coluna vêm SEMPRE do código (nunca do usuário); valores vão por parâmetros ($1, $2...).

// spec = { campo: funçãoValidadora }. Sem "all", só processa os campos presentes no body
// (assim as edições podem ser parciais: mandar só { status } já funciona).
export function parseFields(body = {}, spec, all = false) {
  const out = {};
  for (const [key, sanitize] of Object.entries(spec)) {
    if (all || Object.prototype.hasOwnProperty.call(body, key)) out[key] = sanitize(body[key]);
  }
  return out;
}

export async function insertRow(db, table, data) {
  const cols = Object.keys(data);
  const marks = cols.map((_, i) => `$${i + 1}`);
  const { rows } = await db.query(
    `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${marks.join(', ')}) RETURNING *`,
    Object.values(data),
  );
  return rows[0];
}

export async function updateRow(db, table, id, data) {
  const cols = Object.keys(data);
  if (!cols.length) {
    const { rows } = await db.query(`SELECT * FROM ${table} WHERE id = $1`, [id]);
    return rows[0];
  }
  const sets = cols.map((c, i) => `${c} = $${i + 1}`);
  const { rows } = await db.query(
    `UPDATE ${table} SET ${sets.join(', ')} WHERE id = $${cols.length + 1} RETURNING *`,
    [...Object.values(data), id],
  );
  return rows[0];
}
