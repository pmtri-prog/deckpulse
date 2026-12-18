'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';

import { CHANNEL_LABEL, CHANNELS, type Channel, type EmailDraft } from '@/lib/schemas';

import { CopyButton } from './CopyButton';

const inputCls =
  'w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20';

type CreatedLink = {
  id: string;
  code: string;
  slug: string;
  url: string;
  recipient: string;
  recipientEmail: string | null;
  emailDraft: EmailDraft;
};

export function LinkBuilderCard({
  pages,
  defaultSlug,
}: {
  pages: { slug: string; title: string }[];
  defaultSlug?: string;
}) {
  const router = useRouter();
  const [slug, setSlug] = useState(defaultSlug || pages[0]?.slug || '');
  const [recipient, setRecipient] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [channel, setChannel] = useState<Channel>('zalo');
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedLink | null>(null);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setCreated(null);
    const targetSlug = slug || pages[0]?.slug || '';
    if (!targetSlug) {
      setError('Hãy tải ít nhất 1 file HTML lên trước.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/links', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          slug: targetSlug,
          recipient,
          recipientEmail: recipientEmail || undefined,
          channel,
          code: code || undefined,
          note: note || undefined,
        }),
      });
      const json = (await res.json().catch(() => null)) as CreatedLink | { error?: string } | null;
      if (!res.ok || !json || !('url' in json)) {
        throw new Error((json && 'error' in json && json.error) || 'Không tạo được link tracking.');
      }
      setCreated(json);
      setRecipient('');
      setRecipientEmail('');
      setCode('');
      setNote('');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tạo được link tracking.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
      <div className="mb-4">
        <h2 className="text-base font-semibold text-ink">2. Tạo link gửi riêng cho từng khách (?k=)</h2>
        <p className="text-xs text-muted">
          Mỗi khách 1 link riêng để biết chính xác ai mở, đọc bao lâu và có <strong>forward</strong> cho sếp/team hay không.
        </p>
      </div>

      {pages.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line bg-canvas px-4 py-5 text-center text-xs text-muted">
          Tải file <code className="rounded bg-white px-1">.html</code> ở mục bên trên để bắt đầu tạo link tracking.
        </p>
      ) : (
        <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-12">
          <label className="block space-y-1 sm:col-span-6">
            <span className="text-xs font-medium text-muted">Tài liệu cần gửi</span>
            <select
              value={slug || pages[0]?.slug || ''}
              onChange={(e) => setSlug(e.target.value)}
              className={inputCls}
            >
              {pages.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.title} (/p/{p.slug})
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1 sm:col-span-6">
            <span className="text-xs font-medium text-muted">Người nhận / Brand *</span>
            <input
              type="text"
              required
              maxLength={160}
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder="VD: Chị Linh (Brand Manager · Nexa Coffee)"
              className={inputCls}
            />
          </label>

          <label className="block space-y-1 sm:col-span-5">
            <span className="text-xs font-medium text-muted">Email người nhận (tuỳ chọn)</span>
            <input
              type="email"
              maxLength={200}
              value={recipientEmail}
              onChange={(e) => {
                setRecipientEmail(e.target.value);
                if (e.target.value.includes('@')) setChannel('email');
              }}
              placeholder="linh@nexacoffee.vn"
              className={inputCls}
            />
          </label>

          <label className="block space-y-1 sm:col-span-3">
            <span className="text-xs font-medium text-muted">Kênh gửi</span>
            <select value={channel} onChange={(e) => setChannel(e.target.value as Channel)} className={inputCls}>
              {CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {CHANNEL_LABEL[c]}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1 sm:col-span-4">
            <span className="text-xs font-medium text-muted">Mã ngắn (để trống = tự sinh)</span>
            <input
              type="text"
              maxLength={32}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="VD: nexa-linh"
              className={`${inputCls} font-mono`}
            />
          </label>

          <label className="block space-y-1 sm:col-span-12">
            <span className="text-xs font-medium text-muted">Ghi chú kèm trong email (tuỳ chọn)</span>
            <input
              type="text"
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Gói tiêu chuẩn 185tr, timeline triển khai 3 tuần"
              className={inputCls}
            />
          </label>

          <div className="flex flex-wrap items-center gap-3 sm:col-span-12">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
            >
              {busy ? 'Đang tạo link…' : '+ Tạo link gửi khách'}
            </button>
            {error && <p className="text-xs font-medium text-danger">{error}</p>}
          </div>
        </form>
      )}

      {created && (
        <div className="mt-4 space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-semibold text-ink">Link riêng cho {created.recipient}</p>
              <p className="mt-0.5 break-all font-mono text-accent">{created.url}</p>
            </div>
            <div className="flex items-center gap-2">
              <CopyButton text={created.url} label="Chép link" />
              <a
                href={created.url}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-line bg-surface px-2.5 py-1 font-medium text-ink hover:border-accent"
              >
                Mở thử ↗
              </a>
            </div>
          </div>

          <div className="rounded-xl border border-line bg-surface p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
              <span className="font-medium text-ink">Email mẫu: {created.emailDraft.subject}</span>
              <div className="flex items-center gap-2">
                <CopyButton text={created.emailDraft.body} label="Chép nội dung" />
                <a
                  href={created.emailDraft.mailtoHref}
                  className="rounded-lg bg-accent px-2.5 py-1 font-semibold text-white hover:bg-indigo-700"
                >
                  Mở Mail ↗
                </a>
              </div>
            </div>
            <pre className="max-h-40 overflow-auto whitespace-pre-wrap font-sans text-xs leading-relaxed text-ink">
              {created.emailDraft.body}
            </pre>
          </div>
        </div>
      )}
    </section>
  );
}
