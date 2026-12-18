'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function ArchivePageButton({ id, archived }: { id: string; archived: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    setBusy(true);
    try {
      await fetch(`/api/pages/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ archived: !archived }),
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      disabled={busy}
      onClick={toggle}
      className="text-xs font-medium text-muted hover:text-ink disabled:opacity-50"
    >
      {archived ? 'Khôi phục' : 'Ẩn'}
    </button>
  );
}

export function DeletePageButton({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const onDelete = async () => {
    if (!window.confirm(`Xoá vĩnh viễn trang "${title}"?`)) return;
    setBusy(true);
    try {
      await fetch(`/api/pages/${id}`, { method: 'DELETE' });
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      disabled={busy}
      onClick={onDelete}
      className="text-xs font-medium text-muted hover:text-danger disabled:opacity-50"
    >
      Xoá
    </button>
  );
}

export function ArchiveLinkButton({ id, archived }: { id: string; archived: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    setBusy(true);
    try {
      await fetch(`/api/links/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ archived: !archived }),
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      disabled={busy}
      onClick={toggle}
      className="text-xs font-medium text-muted hover:text-ink disabled:opacity-50"
    >
      {archived ? 'Mở lại' : 'Lưu trữ'}
    </button>
  );
}

export function LogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const logout = async () => {
    setBusy(true);
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  };

  return (
    <button
      type="button"
      disabled={busy}
      onClick={logout}
      className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-muted transition hover:border-slate-300 hover:text-ink"
    >
      Đăng xuất
    </button>
  );
}
