export type BrandConfig = {
  name: string;
  tagline: string;
  signature: string;
  adminName: string;
};

export function getBrandConfig(): BrandConfig {
  return {
    name: process.env.BRAND_NAME?.trim() || 'DeckPulse',
    tagline: process.env.BRAND_TAGLINE?.trim() || 'HTML Share & Track',
    signature: process.env.BRAND_SIGNATURE?.trim() || process.env.BRAND_NAME?.trim() || 'Agency Team',
    adminName: process.env.ADMIN_NAME?.trim() || 'Admin',
  };
}

export function getDatabaseUrl(): string {
  const url =
    process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    process.env.POSTGRES_PRISMA_URL?.trim();
  if (!url) {
    throw new Error('DATABASE_URL is not configured. Set DATABASE_URL (or POSTGRES_URL) in your environment.');
  }
  return url;
}

export function getAdminPassword(): string {
  return process.env.ADMIN_PASSWORD?.trim() || '';
}

export function getAppSecret(): string {
  const explicit = process.env.APP_SECRET?.trim();
  if (explicit) return explicit;
  const fallbackSeed = `${process.env.ADMIN_PASSWORD ?? ''}:${process.env.DATABASE_URL ?? ''}:deckpulse`;
  return fallbackSeed;
}

export function resolveOrigin(requestHeaders?: Headers): string {
  const explicit = process.env.APP_ORIGIN?.trim();
  if (explicit) return explicit.replace(/\/+$/, '');

  if (requestHeaders) {
    const proto = requestHeaders.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
    const host =
      requestHeaders.get('x-forwarded-host')?.split(',')[0]?.trim() ||
      requestHeaders.get('host')?.trim();
    if (host) {
      const scheme = host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : proto;
      return `${scheme}://${host}`;
    }
  }

  const vercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProd) return `https://${vercelProd.replace(/^https?:\/\//, '')}`;
  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) return `https://${vercelUrl.replace(/^https?:\/\//, '')}`;

  return 'http://localhost:3000';
}
