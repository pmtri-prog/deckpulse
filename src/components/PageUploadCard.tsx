'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type DragEvent, type FormEvent, useRef, useState } from 'react';

import { PAGE_KIND_LABEL, PAGE_KINDS, type PageKind, slugifySlug } from '@/lib/schemas';

import { CopyButton } from './CopyButton';

const inputCls =
  'w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20';

type UploadResult = {
  id: string;
  slug: string;
  title: string;
  kind: PageKind;
  url: string;
  updated: boolean;
};

export function PageUploadCard({ origin }: { origin: string }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [fileName, setFileName] = useState('');
  const [fileBytes, setFileBytes] = useState(0);
  const [html, setHtml] = useState('');
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [kind, setKind] = useState<PageKind>('proposal');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UploadResult | null>(null);

  const loadFile = async (file: File | undefined) => {
    setError(null);
    setResult(null);
    if (!file) return;
    if (!/\.html?$/i.test(file.name)) {
      setError('Chỉ hỗ trợ file .html hoặc .htm.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError('File HTML lớn hơn giới hạn 4 MB.');
      return;
    }
    const text = await file.text();
    if (text.trim().length < 20) {
      setError('File HTML trống hoặc không hợp lệ.');
      return;
    }
    setHtml(text);
    setFileName(file.name);
    setFileBytes(file.size);

    const titleMatch = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const extracted = titleMatch?.[1]?.replace(/\s+/g, ' ').trim();
    if (!title) setTitle((extracted || file.name.replace(/\.html?$/i, '')).slice(0, 200));
    if (!slug) setSlug(slugifySlug(file.name));
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    void loadFile(e.dataTransfer.files?.[0]);
  };

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    const cleanSlug = slugifySlug(slug);
    if (!html) {
      setError('Hãy chọn hoặc kéo thả 1 file .html trước.');
      return;
    }
    if (!cleanSlug) {
      setError('Nhập slug URL hợp lệ (chữ thường, số, dấu -).');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/pages', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          slug: cleanSlug,
          title: title.trim() || cleanSlug,
          kind,
          html,
        }),
      });
      const json = (await res.json().catch(() => null)) as UploadResult | { error?: string } | null;
      if (!res.ok || !json || !('url' in json)) {
        throw new Error((json && 'error' in json && json.error) || 'Không tải lên được file HTML.');
      }
      setResult(json);
      setHtml('');
      setFileName('');
      setFileBytes(0);
      setTitle('');
      setSlug('');
      if (fileRef.current) fileRef.current.value = '';
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải lên được file HTML.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-ink">1. Tải file HTML lên</h2>
          <p className="text-xs text-muted">
            Kéo thả 1 file <code className="rounded bg-canvas px-1">.html</code> (≤ 4 MB). Tự gắn{' '}
            <code className="rounded bg-canvas px-1">noindex</code> &amp; script đo lượt xem. Up lại cùng slug sẽ cập nhật thẳng lên link cũ.
          </p>
        </div>
      </div>

      <form onSubmit={onSubmit} className="space-y-3.5">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          onClick={() => fileRef.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${
            dragging
              ? 'border-accent bg-indigo-50/70'
              : fileName
                ? 'border-emerald-300 bg-emerald-50/50'
                : 'border-line bg-canvas/60 hover:border-accent/60'
          }`}
        >
          <input
            ref={fileRef}
            type="file"
            accept=".html,.htm,text/html"
            className="hidden"
            onChange={(e) => void loadFile(e.target.files?.[0])}
          />
          {fileName ? (
            <>
              <p className="text-sm font-semibold text-emerald-800">{fileName}</p>
              <p className="mt-0.5 text-xs text-muted">
                {(fileBytes / 1024).toFixed(1)} KB · Bấm để chọn file khác
              </p>
            </>
          ) : (
            <>
              <p className="text-sm font-medium text-ink">Kéo thả file .html vào đây hoặc bấm để chọn</p>
              <p className="mt-1 text-xs text-muted">Hỗ trợ proposal / báo giá / pitch deck xuất từ AI hoặc code tay</p>
            </>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-12">
          <label className="block space-y-1 sm:col-span-5">
            <span className="text-xs font-medium text-muted">Tên tài liệu</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Proposal Tết 2027 · Nexa Coffee"
              maxLength={200}
              className={inputCls}
            />
          </label>

          <label className="block space-y-1 sm:col-span-4">
            <span className="text-xs font-medium text-muted">Slug URL ({origin}/p/...)</span>
            <input
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="proposal-nexa-coffee"
              maxLength={80}
              className={`${inputCls} font-mono`}
            />
          </label>

          <label className="block space-y-1 sm:col-span-3">
            <span className="text-xs font-medium text-muted">Loại tài liệu</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as PageKind)} className={inputCls}>
              {PAGE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {PAGE_KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={busy || !html}
            className="inline-flex items-center rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'Đang xuất bản…' : '+ Xuất bản trang HTML'}
          </button>
          {error && <p className="text-xs font-medium text-danger">{error}</p>}
        </div>
      </form>

      {result && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs">
          <div className="min-w-0">
            <p className="font-semibold text-emerald-900">
              {result.updated ? 'Đã cập nhật lên link cũ:' : 'Đã xuất bản thành công:'} {result.title}
            </p>
            <p className="mt-0.5 truncate font-mono text-emerald-800">{result.url}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={result.url} label="Chép link" />
            <a
              href={result.url}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-line bg-surface px-2.5 py-1 font-medium text-ink hover:border-accent"
            >
              Mở trang ↗
            </a>
            <Link
              href={`/studio/${result.slug}`}
              className="rounded-lg bg-accent px-2.5 py-1 font-semibold text-white hover:bg-indigo-700"
            >
              Review &amp; Sửa chữ
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}
