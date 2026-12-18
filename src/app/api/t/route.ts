import { NextResponse } from 'next/server';

import { recordBeacon } from '@/lib/decks';
import { beaconInputSchema } from '@/lib/schemas';

function getClientIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0]?.trim() || 'unknown';
  return req.headers.get('x-real-ip')?.trim() || 'unknown';
}

export async function POST(req: Request) {
  const ua = req.headers.get('user-agent') ?? '';
  if (/bot|crawler|spider|headless|facebookexternalhit|zalo-preview/i.test(ua)) {
    return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  }

  let raw: unknown;
  try {
    const text = await req.text();
    raw = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const parsed = beaconInputSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid beacon fields' }, { status: 400 });
  }

  try {
    await recordBeacon(parsed.data, { ip: getClientIp(req), ua });
  } catch (err) {
    console.error('[deckpulse] beacon error:', err);
    return NextResponse.json({ error: 'Tracking failed' }, { status: 500 });
  }

  return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}
