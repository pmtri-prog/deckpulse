'use client';

import { useState } from 'react';

import type { EmailDraft } from '@/lib/schemas';

import { CopyButton } from './CopyButton';

export function EmailDraftButton({ draft }: { draft: EmailDraft }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="text-xs font-medium text-ink underline decoration-line underline-offset-2 hover:text-accent"
      >
        Email
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-xl space-y-3 rounded-2xl border border-line bg-surface p-5 text-left shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <h3 className="text-base font-semibold text-ink">Nội dung email kèm link tracking</h3>
                {draft.to && (
                  <p className="text-xs text-muted">
                    Tới: <strong className="text-ink">{draft.to}</strong>
                  </p>
                )}
              </div>
              <button type="button" onClick={() => setOpen(false)} className="text-sm text-muted hover:text-ink">
                ✕
              </button>
            </div>

            <div className="rounded-xl border border-line bg-canvas px-3 py-2 text-xs">
              <span className="text-muted">Tiêu đề: </span>
              <strong className="text-ink">{draft.subject}</strong>
            </div>

            <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl border border-line bg-surface p-3 font-sans text-xs leading-relaxed text-ink">
              {draft.body}
            </pre>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <CopyButton text={draft.subject} label="Chép tiêu đề" />
              <CopyButton text={draft.body} label="Chép nội dung" />
              <a
                href={draft.mailtoHref}
                className="inline-flex items-center rounded-lg bg-accent px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Mở ứng dụng Email ↗
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
