import { NextResponse } from 'next/server';
import { z } from 'zod';

import { setAdminSessionCookie, verifyAdminPassword } from '@/lib/auth';
import { getAdminPassword } from '@/lib/env';

const bodySchema = z.object({
  password: z.string().min(1),
});

export async function POST(req: Request) {
  if (!getAdminPassword()) {
    return NextResponse.json(
      { error: 'Chưa cấu hình biến môi trường ADMIN_PASSWORD trên server.' },
      { status: 500 },
    );
  }
  const raw = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Nhập mật khẩu quản trị.' }, { status: 400 });
  }
  if (!verifyAdminPassword(parsed.data.password)) {
    return NextResponse.json({ error: 'Mật khẩu không đúng.' }, { status: 401 });
  }
  await setAdminSessionCookie();
  return NextResponse.json({ ok: true });
}
