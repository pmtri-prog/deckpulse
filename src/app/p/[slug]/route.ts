import { NextResponse } from 'next/server';

import { getPublicPage } from '@/lib/decks';
import { slugParamSchema } from '@/lib/schemas';

export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug: rawSlug } = await ctx.params;
  const parsed = slugParamSchema.safeParse(rawSlug);
  if (!parsed.success) {
    return new NextResponse('Không tìm thấy trang.', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow' },
    });
  }

  const page = await getPublicPage(parsed.data);
  if (!page) {
    return new NextResponse('Không tìm thấy trang hoặc tài liệu đã được lưu trữ.', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow' },
    });
  }

  return new NextResponse(page.html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-cache',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}
