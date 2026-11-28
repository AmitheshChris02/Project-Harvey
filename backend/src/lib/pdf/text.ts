// Dependency-light PDF text extraction: walks content streams (inflating FlateDecode with zlib)
// and collects text from Tj / TJ / ' / " operators, breaking lines on T*, Td, TD and ET.
// Good enough for machine-generated invoices; scanned PDFs need OCR and are out of scope.
import { inflateSync } from 'zlib';

function unescapePdfString(raw: string): string {
  return raw.replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (_m, code: string) => {
    switch (code) {
      case 'n': return '\n';
      case 'r': return '\r';
      case 't': return '\t';
      case 'b': return '\b';
      case 'f': return '\f';
      case '(': return '(';
      case ')': return ')';
      case '\\': return '\\';
      default: return String.fromCharCode(parseInt(code, 8));
    }
  });
}

function textFromContent(content: string): string {
  const out: string[] = [];
  let line = '';
  const flush = () => {
    if (line.trim()) out.push(line.trim());
    line = '';
  };
  const token = /\((?:\\.|[^\\)])*\)\s*(?:Tj|'|")|\[(?:\\.|[^\]])*\]\s*TJ|\bT\*|\b(?:-?[\d.]+\s+){2}T[dD]\b|\bET\b/g;
  for (const match of content.matchAll(token)) {
    const value = match[0];
    if (value === 'T*' || value === 'ET' || /T[dD]$/.test(value)) {
      flush();
      continue;
    }
    if (value.endsWith('TJ')) {
      const parts = value.match(/\((?:\\.|[^\\)])*\)/g) ?? [];
      line += parts.map((part) => unescapePdfString(part.slice(1, -1))).join('');
      continue;
    }
    if (value.endsWith("'") || value.endsWith('"')) flush();
    const literal = /\(((?:\\.|[^\\)])*)\)/.exec(value);
    if (literal) line += unescapePdfString(literal[1]);
  }
  flush();
  return out.join('\n');
}

/** Returns the text of every content stream, one line per text line. Throws if the bytes are not a PDF. */
export function extractPdfText(pdf: Buffer): string {
  if (pdf.subarray(0, 5).toString('latin1') !== '%PDF-') throw new Error('NOT_A_PDF');
  const source = pdf.toString('latin1');
  const texts: string[] = [];
  const streamPattern = /<<((?:(?!>>\s*stream)[\s\S])*)>>\s*stream\r?\n/g;
  for (const match of source.matchAll(streamPattern)) {
    const dictionary = match[1];
    const start = (match.index ?? 0) + match[0].length;
    const end = source.indexOf('endstream', start);
    if (end < 0) continue;
    let data = pdf.subarray(start, end);
    if (/\/FlateDecode/.test(dictionary)) {
      try {
        data = inflateSync(data);
      } catch {
        continue;
      }
    } else if (/\/Filter/.test(dictionary)) {
      continue; // images and other encodings carry no text
    }
    const text = textFromContent(data.toString('latin1'));
    if (text) texts.push(text);
  }
  return texts.join('\n');
}
