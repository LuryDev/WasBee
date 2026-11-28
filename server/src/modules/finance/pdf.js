// Relatório financeiro em PDF (PDFKit). Mantém o texto simples e legível.
import PDFDocument from 'pdfkit';
import { brl, brDate, todayBR } from '../../utils/format.js';
import { TX_KIND, TX_STATUS } from '../../utils/constants.js';

const BLUE = '#032D3D'; // azure escuro da marca
const COLS = [
  { key: 'date', title: 'Data', w: 54 },
  { key: 'kind', title: 'Tipo', w: 64 },
  { key: 'description', title: 'Descrição', w: 150 },
  { key: 'who', title: 'Serviço / Cliente', w: 108 },
  { key: 'status', title: 'Situação', w: 44 },
  { key: 'amount', title: 'Valor', w: 95, align: 'right' },
];

export function streamPdf(res, { rows, summary, filterLines, company }) {
  const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: `${company} - Relatório financeiro` } });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="wasbee-financeiro.pdf"');
  doc.pipe(res);

  // Cabeçalho
  doc.font('Helvetica-Bold').fontSize(20).fillColor(BLUE).text(company, 40, 40);
  doc.font('Helvetica').fontSize(12).fillColor('#0f172a').text('Relatório financeiro');
  doc.fontSize(9).fillColor('#64748b').text(`Gerado em ${brDate(todayBR())}`);
  for (const l of filterLines) doc.text(l);
  doc.moveDown(0.8);

  // Resumo (duas colunas)
  const items = [
    ['Entradas (pagas)', summary.income], ['Investimentos (pagos)', summary.investment],
    ['Despesas (pagas)', summary.expense], ['Saldo', summary.balance],
    ['A receber', summary.receivable], ['A pagar', summary.payable],
  ];
  let y = doc.y;
  items.forEach(([label, value], i) => {
    const x = 40 + (i % 2) * 260;
    const yy = y + Math.floor(i / 2) * 30;
    doc.font('Helvetica').fontSize(9).fillColor('#64748b').text(label, x, yy, { width: 240 });
    doc.font('Helvetica-Bold').fontSize(13).fillColor(label === 'Saldo' ? BLUE : '#0f172a').text(brl(value), x, yy + 11, { width: 240 });
  });
  y += 3 * 30 + 12;

  // Tabela
  const drawHeader = (top) => {
    doc.rect(40, top - 3, 515, 16).fill('#eff6ff');
    let x = 40;
    doc.font('Helvetica-Bold').fontSize(8).fillColor(BLUE);
    for (const c of COLS) {
      doc.text(c.title, x + 2, top + 1, { width: c.w - 4, align: c.align ?? 'left' });
      x += c.w;
    }
    return top + 18;
  };
  y = drawHeader(y);

  doc.font('Helvetica').fontSize(8);
  for (const r of rows) {
    if (y > 785) {
      doc.addPage();
      y = drawHeader(40);
      doc.font('Helvetica').fontSize(8);
    }
    const cells = {
      date: brDate(r.ref_date),
      kind: TX_KIND[r.kind],
      description: r.description,
      who: [r.service_name, r.client_name].filter(Boolean).join(' / ') || '-',
      status: TX_STATUS[r.status],
      amount: `${r.kind === 'income' ? '+' : '-'} ${brl(r.amount)}`,
    };
    let x = 40;
    doc.fillColor('#0f172a');
    for (const c of COLS) {
      doc.text(String(cells[c.key]), x + 2, y, { width: c.w - 4, height: 10, ellipsis: true, align: c.align ?? 'left' });
      x += c.w;
    }
    doc.moveTo(40, y + 11).lineTo(555, y + 11).strokeColor('#e2e8f0').lineWidth(0.5).stroke();
    y += 14;
  }
  if (!rows.length) doc.fillColor('#64748b').text('Nenhuma movimentação no filtro escolhido.', 42, y);
  doc.end();
}
