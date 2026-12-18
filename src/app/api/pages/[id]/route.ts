import { NextResponse } from 'next/server';
import { z } from 'zod';

import { requireAdminApi } from '@/lib/auth';
import { deletePage, setPageArchived } from '@/lib/decks';

const idSchema = z.string().uuid();
const patchSchema = z.object({ archived: z.boolean() });

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  const { id } = await ctx.params;
  if (!idSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'ID không hợp lệ.' }, { status: 400 });
  }
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Dữ liệu không hợp lệ.' }, { status: 400 });
  }
  await setPageArchived(id, parsed.data.archived);
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  const { id } = await ctx.params;
  if (!idSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'ID không hợp lệ.' }, { status: 400 });
  }
  await deletePage(id);
  return NextResponse.json({ ok: true });
}
