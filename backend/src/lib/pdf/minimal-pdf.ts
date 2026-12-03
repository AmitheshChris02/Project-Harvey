// Builds a valid, spec-compliant single-page PDF 1.4 binary containing plain text lines
// so pdf-parse extracts deterministic invoice and municipal bond fields without external tools.

function escapePdfString(text: string): string {
  return text
    .replaceAll('\\', '\\\\')
    .replaceAll('(', '\\(')
    .replaceAll(')', '\\)');
}

export function buildTextPdf(lines: string[]): Buffer {
  const ops = ['BT', '/F1 12 Tf', '50 740 Td', '18 TL'];
  lines.forEach((line, index) => {
    if (index > 0) ops.push('T*');
    ops.push(`(${escapePdfString(line)}) Tj`);
  });
  ops.push('ET');
  const contentStream = `${ops.join('\n')}\n`;
  const contentBytes = Buffer.byteLength(contentStream, 'utf8');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${contentBytes} >>\nstream\n${contentStream}endstream\nendobj\n`,
  ];

  const header = '%PDF-1.4\n';
  const offsets: number[] = [];
  let cursor = Buffer.byteLength(header, 'utf8');
  for (const obj of objects) {
    offsets.push(cursor);
    cursor += Buffer.byteLength(obj, 'utf8');
  }

  const xrefLines = [
    'xref',
    `0 ${objects.length + 1}`,
    '0000000000 65535 f ',
    ...offsets.map((off) => `${String(off).padStart(10, '0')} 00000 n `),
  ];
  const xref = `${xrefLines.join('\n')}\n`;
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${cursor}\n%%EOF\n`;

  return Buffer.from(header + objects.join('') + xref + trailer, 'utf8');
}

export function buildSampleInvoicePdf(input: {
  invoiceNumber?: string;
  supplierName?: string;
  payerName?: string;
  invoiceDate?: string;
  dueDate?: string;
  amountMinor?: string;
} = {}): Buffer {
  return buildTextPdf([
    'TAX INVOICE',
    `Invoice Number: ${input.invoiceNumber ?? 'INV-2026-0143'}`,
    `Supplier: ${input.supplierName ?? 'SteelCo Pvt Ltd'}`,
    `Bill To: ${input.payerName ?? 'Tata Motors Ltd'}`,
    `Invoice Date: ${input.invoiceDate ?? '2026-11-01'}`,
    `Due Date: ${input.dueDate ?? '2026-12-31'}`,
    `Total Amount: INR ${input.amountMinor ?? '7250000'}`,
  ]);
}

export function buildSampleBondPdf(input: {
  issuanceReference?: string;
  issuerName?: string;
  faceValueMinor?: string;
  issueDate?: string;
  maturityDate?: string;
  description?: string;
} = {}): Buffer {
  return buildTextPdf([
    'MUNICIPAL BOND OFFERING MEMORANDUM',
    `Issuance Reference: ${input.issuanceReference ?? 'CHENNAI-2026-01'}`,
    `Municipal Issuer: ${input.issuerName ?? 'Chennai Municipal Corporation'}`,
    `Face Value: INR ${input.faceValueMinor ?? '100000000'}`,
    `Issue Date: ${input.issueDate ?? '2026-12-03'}`,
    `Maturity Date: ${input.maturityDate ?? '2027-12-03'}`,
    `Project Description: ${input.description ?? 'Chennai water supply upgrade project'}`,
  ]);
}
