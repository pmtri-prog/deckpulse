'use client';

import { useState } from 'react';

export function CopyButton({
  text,
  label = 'Chép',
  copiedLabel = 'Đã chép ✓',
  className,
}: {
  text: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <button
      type="button"
      onClick={onCopy}
      className={
        className ??
        'inline-flex items-center rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink transition hover:border-accent hover:text-accent'
      }
    >
      {copied ? copiedLabel : label}
    </button>
  );
}
