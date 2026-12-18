'use client';

import { useEffect, useState } from 'react';

const KEY = 'dp_notrack';

export function SelfExcludeToggle() {
  const [excluded, setExcluded] = useState<boolean | null>(null);

  useEffect(() => {
    try {
      setExcluded(localStorage.getItem(KEY) === '1');
    } catch {
      setExcluded(false);
    }
  }, []);

  if (excluded === null) return null;

  const toggle = () => {
    const next = !excluded;
    try {
      if (next) localStorage.setItem(KEY, '1');
      else localStorage.removeItem(KEY);
    } catch {
      // ignore storage errors
    }
    setExcluded(next);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
        excluded
          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
          : 'border-line bg-surface text-muted hover:border-accent hover:text-ink'
      }`}
      title="Tránh tính lượt mở thử của chính máy bạn vào thống kê khách hàng"
    >
      <span className={`h-2 w-2 rounded-full ${excluded ? 'bg-emerald-600' : 'bg-slate-400'}`} />
      <span>{excluded ? 'Máy này: không đếm lượt xem' : 'Tắt đếm lượt xem máy này'}</span>
    </button>
  );
}
