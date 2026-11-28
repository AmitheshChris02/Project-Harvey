// Minimal single-page PDF writer for demo invoices and tests (Helvetica, one text line per entry).
function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

export function buildSimplePdf(lines: string[]): Buffer {
  const content = ['BT', '/F1 11 Tf', '14 TL', '50 790 Td']
    .concat(lines.flatMap((line, index) => (index === 0 ? [`(${escapeText(line)}) Tj`] : ['T*', `(${escapeText(line)}) Tj`])))
    .concat(['ET'])
    .join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(body, 'latin1'));
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(body, 'latin1');
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

export type DemoInvoice = {
  documentNumber: string;
  supplierName: string;
  buyerName: string;
  issueDate: string;
  dueDate: string;
  amountRupees: string;
  financialYear?: string;
};

export function buildInvoicePdf(invoice: DemoInvoice): Buffer {
  return buildSimplePdf([
    'TAX INVOICE',
    `Invoice Number: ${invoice.documentNumber}`,
    `Supplier: ${invoice.supplierName}`,
    `Buyer: ${invoice.buyerName}`,
    `Invoice Date: ${invoice.issueDate}`,
    `Due Date: ${invoice.dueDate}`,
    `Amount: INR ${invoice.amountRupees}`,
    ...(invoice.financialYear ? [`Financial Year: ${invoice.financialYear}`] : []),
  ]);
}
