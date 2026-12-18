import { NextResponse } from 'next/server';

import { requireAdminApi } from '@/lib/auth';
import { createTrackingLink } from '@/lib/decks';
import { resolveOrigin } from '@/lib/env';
import { linkCreateSchema } from '@/lib/schemas';

export async function POST(req: Request) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  const raw = await req.json().catch(() => null);
  const parsed = linkCreateSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    return NextResponse.json(
      { error: Object.values(fieldErrors).flat()[0] || 'Thông tin link chưa hợp lệ.', fieldErrors },
      { status: 400 },
    );
  }

  try {
    const origin = resolveOrigin(req.headers);
    const created = await createTrackingLink(parsed.data, origin);
    return NextResponse.json(created);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Không tạo được link tracking.' },
      { status: 400 },
    );
  }
}
