import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildSampleBondPdf, buildSampleInvoicePdf } from '../src/lib/pdf/minimal-pdf';

async function main() {
  const outDir = path.resolve(__dirname, '../../samples');
  await mkdir(outDir, { recursive: true });

  const invoicePath = path.join(outDir, 'sample-invoice.pdf');
  const bondPath = path.join(outDir, 'sample-municipal-bond.pdf');

  await writeFile(invoicePath, buildSampleInvoicePdf());
  await writeFile(bondPath, buildSampleBondPdf());

  console.log(`Generated sample PDFs (gitignored):\n  - ${invoicePath}\n  - ${bondPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
