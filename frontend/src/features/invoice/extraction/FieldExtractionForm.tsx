import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button, Card, Input } from '../../../components/ui';
import type { InvoiceFields } from '../../../types/invoice';

const date = z.string().regex(/^\d{2}\/\d{2}\/\d{4}$/, 'Use DD/MM/YYYY');
const schema = z.object({ invoiceNumber: z.string().min(1), invoiceDate: date, dueDate: date, sellerName: z.string().min(1), sellerGSTIN: z.string().min(1), buyerName: z.string().min(1), buyerGSTIN: z.string().min(1), poNumber: z.string().optional(), invoiceAmount: z.coerce.number().positive(), taxAmount: z.coerce.number().min(0), totalAmount: z.coerce.number().positive(), paymentTerms: z.coerce.number().positive() });
const defaults: InvoiceFields = { invoiceNumber: 'INV-2026-NEW', invoiceDate: '01/11/2026', dueDate: '01/12/2026', sellerName: '', sellerGSTIN: '', buyerName: '', buyerGSTIN: '', poNumber: '', invoiceAmount: 0, taxAmount: 0, totalAmount: 0, paymentTerms: 30 };
const labels: Record<keyof InvoiceFields, string> = { invoiceNumber: 'Invoice number', invoiceDate: 'Invoice date', dueDate: 'Due date', sellerName: 'Seller legal name', sellerGSTIN: 'Seller GSTIN', buyerName: 'Buyer legal name', buyerGSTIN: 'Buyer GSTIN', poNumber: 'Purchase order number', invoiceAmount: 'Taxable invoice amount', taxAmount: 'Tax amount', totalAmount: 'Total invoice amount', paymentTerms: 'Payment terms (days)' };

export default function FieldExtractionForm({ fileName, onComplete }: { fileName?: string; onComplete: (fields: InvoiceFields) => void }) {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<InvoiceFields>({ resolver: zodResolver(schema), defaultValues: defaults });
  return <Card className="p-6"><div className="mb-5"><h2 className="section-title">Review field mappings</h2><p className="mt-1 text-sm text-slate-500">The PDF extraction is shown as editable platform fields{fileName ? ` for ${fileName}` : ''}. Confirm each value before continuing.</p></div><form className="grid gap-3 sm:grid-cols-2" onSubmit={handleSubmit(onComplete)}>{(Object.keys(defaults) as Array<keyof InvoiceFields>).map((key) => <Input key={key} label={labels[key]} type={typeof defaults[key] === 'number' ? 'number' : 'text'} error={errors[key]?.message as string} {...register(key, { valueAsNumber: typeof defaults[key] === 'number' })} />)}<div className="sm:col-span-2"><Button type="submit" loading={isSubmitting}>Confirm mappings and continue</Button></div></form></Card>;
}
