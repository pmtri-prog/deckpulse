import { NextResponse } from 'next/server';

import { saveInlineHtml, verifyGuestReviewToken } from '@/lib/review';
import { inlineSaveSchema } from '@/lib/schemas';

export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const link = await verifyGuestReviewToken(token);
  if (!link) return NextResponse.json({ error: 'Link review đã hết hạn hoặc bị thu hồi.' }, { status: 404 });
  if (!link.allowEdit) {
    return NextResponse.json({ error: 'Link review này chỉ cho phép góp ý, không cho sửa chữ.' }, { status: 403 });
  }

  const parsed = inlineSaveSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Nội dung HTML không hợp lệ.' }, { status: 400 });

  const res = await saveInlineHtml(link.slug, parsed.data);
  return NextResponse.json(res);
}
