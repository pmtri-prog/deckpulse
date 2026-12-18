import { NextResponse } from 'next/server';

import { requireAdminApi } from '@/lib/auth';
import { publishPage } from '@/lib/decks';
import { resolveOrigin } from '@/lib/env';
import { pageUploadSchema } from '@/lib/schemas';

export async function POST(req: Request) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  const raw = await req.json().catch(() => null);
  const parsed = pageUploadSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    return NextResponse.json(
      { error: Object.values(fieldErrors).flat()[0] || 'Dữ liệu HTML không hợp lệ.', fieldErrors },
      { status: 400 },
    );
  }

  try {
    const origin = resolveOrigin(req.headers);
    const result = await publishPage(parsed.data, origin);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Không tải lên được file HTML.' },
      { status: 500 },
    );
  }
}
