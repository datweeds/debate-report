import { NextRequest, NextResponse } from 'next/server';
import { lockSafe } from '@/lib/lockSafe';
import { guard } from '@/lib/library/http';
import { MAX_IMPORT_BYTES, planImport, runImport } from '@/lib/library/transfer';

type Params = { params: Promise<{ id: string }> };

// POST multipart: file, mode ('preview' | 'import'), societyOwner? ('' = none), enrich? ('1') — librarians.
// Preview says what would happen and changes nothing; import does it.
async function handlePOST(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'librarian');
  if ('res' in g) return g.res;
  const { a } = g;
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'Choose the file exported from LibraryThing' }, { status: 400 });
  if (file.size > MAX_IMPORT_BYTES) return NextResponse.json({ error: 'The file is too large (15 MB at most)' }, { status: 400 });
  const owner = form!.get('societyOwner');
  const plan = await planImport(a.societyId, file.name, Buffer.from(await file.arrayBuffer()),
    { societyOwner: typeof owner === 'string' ? (owner === '' ? null : owner.slice(0, 120)) : undefined });
  if (!plan.ok) return NextResponse.json({ error: plan.error }, { status: 400 });
  if (form!.get('mode') !== 'import') {
    return NextResponse.json({ format: plan.format, societyOwner: plan.societyOwner, owners: plan.owners, summary: plan.summary,
      sample: plan.rows.filter(r => !r.skip).slice(0, 8).map(r => ({ ...r.input, tags: r.tags, copies: r.copies, owner: r.ownerLabel, loanable: r.loanable })) });
  }
  const done = await runImport(a.societyId, plan, a.userId, { enrich: form!.get('enrich') === '1' });
  return NextResponse.json({ ...done, loans: plan.summary.loans }, { status: 201 });
}

export const POST = lockSafe(handlePOST);
