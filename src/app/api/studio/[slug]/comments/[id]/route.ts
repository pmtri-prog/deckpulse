import { NextResponse } from 'next/server';
import { z } from 'zod';

import { requireAdminApi } from '@/lib/auth';
import { archiveComment, resolveComment } from '@/lib/review';
import { commentPatchSchema, slugParamSchema } from '@/lib/schemas';

const idSchema = z.string().uuid();

export async function PATCH(req: Request, ctx: { params: Promise<{ slug: string; id: string }> }) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  const { slug: rawSlug, id } = await ctx.params;
  const slugParsed = slugParamSchema.safeParse(rawSlug);
  if (!slugParsed.success || !idSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Tham số không hợp lệ.' }, { status: 400 });
  }

  const parsed = commentPatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Dữ liệu cập nhật không hợp lệ.' }, { status: 400 });
  }

  if (parsed.data.action === 'archive') {
    const comments = await archiveComment(slugParsed.data, id);
    return NextResponse.json({ comments });
  }

  const comments = await resolveComment(
    slugParsed.data,
    id,
    parsed.data.resolved,
    parsed.data.actorName,
    parsed.data.resolutionNote,
  );
  return NextResponse.json({ comments });
}
