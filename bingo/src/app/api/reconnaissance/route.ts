import { NextResponse, type NextRequest } from 'next/server';
import { recognizeObject, visionEnabled } from '@/lib/vision';

export const runtime = 'nodejs';

const MAX_BYTES = 4 * 1024 * 1024;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 20;
const hits = new Map<string, { count: number; reset: number }>();

/** Limite simple par adresse IP (une instance). En production multi-instance, utilisez un stockage partagé. */
function allow(ip: string): boolean {
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || entry.reset < now) {
    hits.set(ip, { count: 1, reset: now + WINDOW_MS });
    return true;
  }
  entry.count += 1;
  return entry.count <= MAX_PER_WINDOW;
}

export async function GET() {
  return NextResponse.json({ enabled: visionEnabled() });
}

export async function POST(request: NextRequest) {
  if (!visionEnabled()) {
    return NextResponse.json({ ok: false, reason: 'disabled' }, { status: 501 });
  }
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (!allow(ip)) {
    return NextResponse.json({ ok: false, reason: 'rate_limited' }, { status: 429 });
  }
  let file: File | null = null;
  try {
    const form = await request.formData();
    const value = form.get('photo');
    file = value instanceof File ? value : null;
  } catch {
    file = null;
  }
  if (!file || !file.type.startsWith('image/')) {
    return NextResponse.json({ ok: false, reason: 'invalid' }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ ok: false, reason: 'too_large' }, { status: 413 });
  }
  const base64 = Buffer.from(await file.arrayBuffer()).toString('base64');
  const outcome = await recognizeObject(base64);
  return NextResponse.json(outcome, { status: outcome.ok ? 200 : 200 });
}
