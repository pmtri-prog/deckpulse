import { NextResponse } from 'next/server';

import { requireAdminApi } from '@/lib/auth';
import { saveInlineHtml } from '@/lib/review';
import { inlineSaveSchema, slugParamSchema } from '@/lib/schemas';

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  const { slug: rawSlug } = await ctx.params;
  const slugParsed = slugParamSchema.safeParse(rawSlug);
  if (!slugParsed.success) return NextResponse.json({ error: 'Slug không hợp lệ.' }, { status: 400 });

  const parsed = inlineSaveSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Nội dung HTML không hợp lệ.' }, { status: 400 });
  }

  try {
    const res = await saveInlineHtml(slugParsed.data, parsed.data);
    return NextResponse.json(res);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Không lưu được HTML.' }, { status: 400 });
  }
}
