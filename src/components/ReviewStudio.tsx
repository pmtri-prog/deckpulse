'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  capturePinAnchor,
  captureSelectionAnchor,
  elementLabelFor,
  enableInlineEditing,
  injectOverlayStyles,
  pickMeaningfulTarget,
  resolveAnchorElement,
  serializeCleanDocument,
} from '@/lib/review-dom';
import {
  buildAiFeedbackPrompt,
  COMMENT_SCOPE_LABEL,
  type CommentAnchor,
  type CommentScope,
  type CommentThread,
  relativeTimeVi,
  type ReviewContext,
  type ReviewLinkRow,
} from '@/lib/schemas';

type StudioMode = 'view' | 'pin' | 'edit';
type ViewportMode = 'desktop' | 'mobile';
type SortMode = 'position' | 'latest';

type DraftComposer = {
  scope: CommentScope;
  baseScope: CommentScope;
  anchor: CommentAnchor;
  x: number;
  y: number;
  body: string;
};

type SelectionPill = {
  anchor: CommentAnchor;
  x: number;
  y: number;
};

type PinBadgePosition = {
  thread: CommentThread;
  index: number;
  x: number;
  y: number;
  visible: boolean;
};

const GUEST_NAME_STORAGE_KEY = 'dp_reviewer_name';

function AuthorBadge({ kind, name }: { kind: CommentThread['authorKind']; name: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
      <span>{name}</span>
      {kind === 'ai' && (
        <span className="rounded-md bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-indigo-700">
          AI
        </span>
      )}
      {kind === 'guest' && (
        <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
          Khách / Team
        </span>
      )}
    </span>
  );
}

export function ReviewStudio({
  initialContext,
  brandName = 'DeckPulse',
  guestToken,
}: {
  initialContext: ReviewContext;
  brandName?: string;
  guestToken?: string;
}) {
  const isGuest = initialContext.viewerMode === 'guest';
  const apiBase = isGuest
    ? `/api/review/${encodeURIComponent(guestToken ?? '')}`
    : `/api/studio/${encodeURIComponent(initialContext.slug)}`;

  const [ctx, setCtx] = useState<ReviewContext>(initialContext);
  const [comments, setComments] = useState<CommentThread[]>(initialContext.comments);
  const [shareLinks, setShareLinks] = useState<ReviewLinkRow[]>(initialContext.shareLinks);

  const [mode, setMode] = useState<StudioMode>('view');
  const [viewport, setViewport] = useState<ViewportMode>('desktop');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [showPins, setShowPins] = useState(true);
  const [hideResolved, setHideResolved] = useState(true);
  const [sortMode, setSortMode] = useState<SortMode>('position');
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);

  const [draft, setDraft] = useState<DraftComposer | null>(null);
  const [scopeMenuOpen, setScopeMenuOpen] = useState(false);
  const [selectionPill, setSelectionPill] = useState<SelectionPill | null>(null);
  const [pageCommentBody, setPageCommentBody] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [openReplyFor, setOpenReplyFor] = useState<string | null>(null);

  const [guestName, setGuestName] = useState(initialContext.viewerName ?? '');
  const [dirtyEdits, setDirtyEdits] = useState(0);
  const [savingHtml, setSavingHtml] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'err' | 'info' } | null>(null);

  const [shareOpen, setShareOpen] = useState(false);
  const [shareLabel, setShareLabel] = useState('');
  const [shareAllowEdit, setShareAllowEdit] = useState(false);
  const [shareTtlDays, setShareTtlDays] = useState(14);
  const [freshShareUrl, setFreshShareUrl] = useState<string | null>(null);
  const [creatingShare, setCreatingShare] = useState(false);

  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [pinPositions, setPinPositions] = useState<PinBadgePosition[]>([]);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const hoveredElRef = useRef<HTMLElement | null>(null);
  const activeElRef = useRef<HTMLElement | null>(null);
  const editCleanupRef = useRef<(() => void) | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const modeRef = useRef<StudioMode>(mode);
  modeRef.current = mode;

  const notify = useCallback((text: string, tone: 'ok' | 'err' | 'info' = 'ok') => {
    setToast({ text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3600);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!isGuest) return;
    try {
      const saved = localStorage.getItem(GUEST_NAME_STORAGE_KEY);
      if (saved) setGuestName(saved);
    } catch {
      // ignore storage errors
    }
  }, [isGuest]);

  const persistGuestName = useCallback(
    (name: string) => {
      setGuestName(name);
      if (!isGuest) return;
      try {
        localStorage.setItem(GUEST_NAME_STORAGE_KEY, name);
      } catch {
        // ignore
      }
    },
    [isGuest],
  );

  const openCount = useMemo(() => comments.filter((c) => c.status === 'open').length, [comments]);
  const visibleThreads = useMemo(() => {
    const base = hideResolved ? comments.filter((c) => c.status === 'open') : [...comments];
    if (sortMode === 'position') {
      return base.sort((a, b) => {
        const aIsPage = a.scope === 'page' ? 1 : 0;
        const bIsPage = b.scope === 'page' ? 1 : 0;
        if (aIsPage !== bIsPage) return aIsPage - bIsPage;
        const ay = a.anchor.docY ?? Number.MAX_SAFE_INTEGER;
        const by = b.anchor.docY ?? Number.MAX_SAFE_INTEGER;
        if (ay !== by) return ay - by;
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      });
    }
    return base.sort((a, b) => {
      const aLast = a.replies[a.replies.length - 1]?.createdAt ?? a.updatedAt;
      const bLast = b.replies[b.replies.length - 1]?.createdAt ?? b.updatedAt;
      return new Date(bLast).getTime() - new Date(aLast).getTime();
    });
  }, [comments, hideResolved, sortMode]);

  const threadNumberMap = useMemo(() => {
    const anchored = comments
      .filter((c) => c.status === 'open' && c.scope !== 'page')
      .sort((a, b) => (a.anchor.docY ?? 999999) - (b.anchor.docY ?? 999999));
    const map = new Map<string, number>();
    anchored.forEach((t, i) => map.set(t.id, i + 1));
    return map;
  }, [comments]);

  const refreshComments = useCallback(async () => {
    try {
      const res = await fetch(`${apiBase}/comments`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { comments?: CommentThread[] };
      if (Array.isArray(data.comments)) setComments(data.comments);
    } catch {
      // silent background refresh
    }
  }, [apiBase]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible' && !draft) {
        void refreshComments();
      }
    }, 15_000);
    return () => clearInterval(interval);
  }, [refreshComments, draft]);

  const recomputePins = useCallback(() => {
    const iframe = iframeRef.current;
    const stage = stageRef.current;
    const doc = iframe?.contentDocument;
    if (!iframe || !stage || !doc || !showPins) {
      setPinPositions([]);
      return;
    }

    const stageRect = stage.getBoundingClientRect();
    const iframeRect = iframe.getBoundingClientRect();
    const offsetX = iframeRect.left - stageRect.left;
    const offsetY = iframeRect.top - stageRect.top;

    const next: PinBadgePosition[] = [];
    for (const thread of comments) {
      if (thread.status !== 'open' || thread.scope === 'page') continue;
      const idx = threadNumberMap.get(thread.id);
      if (!idx) continue;
      const el = resolveAnchorElement(doc, thread.anchor);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const px = rect.left + rect.width * (thread.anchor.posX ?? 0.92);
      const py = rect.top + rect.height * (thread.anchor.posY ?? 0.2);
      const visible = py >= 8 && py <= iframeRect.height - 8 && px >= 8 && px <= iframeRect.width - 8;
      next.push({
        thread,
        index: idx,
        x: offsetX + Math.min(Math.max(18, px), iframeRect.width - 18),
        y: offsetY + py,
        visible,
      });
    }
    setPinPositions(next);
  }, [comments, showPins, threadNumberMap]);

  useEffect(() => {
    if (!iframeLoaded) return;
    recomputePins();
  }, [iframeLoaded, recomputePins, viewport, sidebarOpen]);

  const clearHover = useCallback(() => {
    if (hoveredElRef.current) {
      hoveredElRef.current.removeAttribute('data-dp-hover');
      hoveredElRef.current = null;
    }
  }, []);

  const openComposerAt = useCallback(
    (scope: CommentScope, anchor: CommentAnchor, iframeX: number, iframeY: number, initialChar = '') => {
      const iframe = iframeRef.current;
      const stage = stageRef.current;
      if (!iframe || !stage) return;
      const stageRect = stage.getBoundingClientRect();
      const iframeRect = iframe.getBoundingClientRect();
      const rawX = iframeRect.left - stageRect.left + iframeX;
      const rawY = iframeRect.top - stageRect.top + iframeY;
      const x = Math.min(Math.max(16, rawX), Math.max(16, stageRect.width - 360));
      const y = Math.min(Math.max(56, rawY + 14), Math.max(56, stageRect.height - 230));
      setSelectionPill(null);
      setScopeMenuOpen(false);
      setDraft({ scope, baseScope: scope, anchor, x, y, body: initialChar });
      setTimeout(() => composerInputRef.current?.focus(), 20);
    },
    [],
  );

  useEffect(() => {
    if (!iframeLoaded) return;
    const iframe = iframeRef.current;
    const doc = iframe?.contentDocument;
    const win = iframe?.contentWindow;
    if (!iframe || !doc || !win) return;

    injectOverlayStyles(doc);

    let rafId = 0;
    const schedulePins = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(recomputePins);
    };

    const onMouseMove = (e: MouseEvent) => {
      if (modeRef.current !== 'pin') {
        clearHover();
        return;
      }
      const target = pickMeaningfulTarget(e.target, doc);
      if (target === hoveredElRef.current) return;
      clearHover();
      if (target) {
        target.setAttribute('data-dp-hover', elementLabelFor(target));
        hoveredElRef.current = target;
      }
    };

    const onMouseLeave = () => clearHover();

    const onClick = (e: MouseEvent) => {
      if (modeRef.current !== 'pin' || !ctx.canComment) return;
      const sel = doc.getSelection();
      if (sel && !sel.isCollapsed && sel.toString().trim().length >= 2) return;

      const target = pickMeaningfulTarget(e.target, doc);
      if (!target) return;
      e.preventDefault();
      e.stopPropagation();
      clearHover();
      const anchor = capturePinAnchor(target, doc, e.clientX, e.clientY);
      openComposerAt('pin', anchor, e.clientX, e.clientY);
    };

    const onMouseUp = () => {
      if (modeRef.current === 'edit' || !ctx.canComment) {
        setSelectionPill(null);
        return;
      }
      setTimeout(() => {
        const captured = captureSelectionAnchor(doc);
        if (!captured) {
          setSelectionPill(null);
          return;
        }
        const stage = stageRef.current;
        if (!stage) return;
        const stageRect = stage.getBoundingClientRect();
        const iframeRect = iframe.getBoundingClientRect();
        const x = iframeRect.left - stageRect.left + captured.rect.left + captured.rect.width / 2;
        const y = iframeRect.top - stageRect.top + captured.rect.top - 44;
        setSelectionPill({
          anchor: captured.anchor,
          x: Math.min(Math.max(120, x), Math.max(120, stageRect.width - 140)),
          y: Math.max(14, y),
        });
      }, 15);
    };

    const onIframeKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDraft(null);
        setSelectionPill(null);
        if (modeRef.current === 'pin') setMode('view');
        return;
      }
      if (modeRef.current === 'edit') return;

      const sel = doc.getSelection();
      if (
        ctx.canComment &&
        sel &&
        !sel.isCollapsed &&
        sel.toString().trim().length >= 2 &&
        e.key.length === 1 &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        const captured = captureSelectionAnchor(doc);
        if (captured) {
          e.preventDefault();
          openComposerAt('quote', captured.anchor, captured.rect.left, captured.rect.top + captured.rect.height, e.key);
          return;
        }
      }

      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (
        ctx.canComment &&
        (e.key === 'c' || e.key === 'C') &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        tag !== 'input' &&
        tag !== 'textarea'
      ) {
        e.preventDefault();
        setMode((m) => (m === 'pin' ? 'view' : 'pin'));
      }
    };

    win.addEventListener('scroll', schedulePins, { passive: true });
    win.addEventListener('resize', schedulePins, { passive: true });
    doc.addEventListener('mousemove', onMouseMove, true);
    doc.addEventListener('mouseleave', onMouseLeave);
    doc.addEventListener('click', onClick, true);
    doc.addEventListener('mouseup', onMouseUp);
    doc.addEventListener('keydown', onIframeKeyDown);

    schedulePins();

    return () => {
      cancelAnimationFrame(rafId);
      win.removeEventListener('scroll', schedulePins);
      win.removeEventListener('resize', schedulePins);
      doc.removeEventListener('mousemove', onMouseMove, true);
      doc.removeEventListener('mouseleave', onMouseLeave);
      doc.removeEventListener('click', onClick, true);
      doc.removeEventListener('mouseup', onMouseUp);
      doc.removeEventListener('keydown', onIframeKeyDown);
      clearHover();
    };
  }, [iframeLoaded, clearHover, recomputePins, openComposerAt, ctx.canComment]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (draft) return setDraft(null);
        if (selectionPill) return setSelectionPill(null);
        if (shareOpen) return setShareOpen(false);
        if (mode === 'pin') setMode('view');
        return;
      }
      const target = e.target as HTMLElement | null;
      const isTyping =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (isTyping || e.metaKey || e.ctrlKey || e.altKey) return;

      if ((e.key === 'c' || e.key === 'C') && ctx.canComment && mode !== 'edit') {
        e.preventDefault();
        setMode((m) => (m === 'pin' ? 'view' : 'pin'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [draft, selectionPill, shareOpen, mode, ctx.canComment]);

  useEffect(() => {
    if (mode !== 'edit') {
      editCleanupRef.current?.();
      editCleanupRef.current = null;
      return;
    }
    setDraft(null);
    setSelectionPill(null);
    clearHover();
    const doc = iframeRef.current?.contentDocument;
    if (!doc) return;
    editCleanupRef.current = enableInlineEditing(doc, (count) => setDirtyEdits(count));
    return () => {
      editCleanupRef.current?.();
      editCleanupRef.current = null;
    };
  }, [mode, iframeLoaded, clearHover]);

  const focusThread = useCallback((thread: CommentThread) => {
    setActiveThreadId(thread.id);
    setSidebarOpen(true);
    const doc = iframeRef.current?.contentDocument;
    if (!doc) return;
    if (activeElRef.current) {
      activeElRef.current.removeAttribute('data-dp-active');
      activeElRef.current = null;
    }
    if (thread.scope === 'page') return;
    const el = resolveAnchorElement(doc, thread.anchor);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.setAttribute('data-dp-active', '1');
    activeElRef.current = el;
    setTimeout(() => {
      if (activeElRef.current === el) {
        el.removeAttribute('data-dp-active');
        activeElRef.current = null;
      }
    }, 2600);
  }, []);

  const postComment = useCallback(
    async (payload: { parentId?: string; scope: CommentScope; anchor?: CommentAnchor; body: string }) => {
      const trimmed = payload.body.trim();
      if (!trimmed) return false;
      if (isGuest && !guestName.trim()) {
        notify('Nhập tên của bạn ở đầu cột Góp ý trước khi gửi nhé.', 'err');
        setSidebarOpen(true);
        return false;
      }
      setSubmitting(true);
      try {
        const res = await fetch(`${apiBase}/comments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            body: trimmed,
            authorName: isGuest ? guestName.trim() : undefined,
          }),
        });
        const data = (await res.json()) as { id?: string; comments?: CommentThread[]; error?: string };
        if (!res.ok) {
          notify(data.error || 'Không gửi được góp ý.', 'err');
          return false;
        }
        if (Array.isArray(data.comments)) setComments(data.comments);
        if (data.id && !payload.parentId) setActiveThreadId(data.id);
        setSidebarOpen(true);
        notify(payload.parentId ? 'Đã gửi phản hồi.' : 'Đã lưu góp ý.');
        return true;
      } catch {
        notify('Lỗi kết nối khi gửi góp ý.', 'err');
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [apiBase, guestName, isGuest, notify],
  );

  const handleSubmitDraft = async () => {
    if (!draft) return;
    const finalAnchor: CommentAnchor =
      draft.scope === 'page'
        ? {}
        : draft.scope === 'pin'
          ? { ...draft.anchor, quoteText: undefined, prefix: undefined, suffix: undefined }
          : draft.anchor;
    const ok = await postComment({ scope: draft.scope, anchor: finalAnchor, body: draft.body });
    if (ok) {
      setDraft(null);
      iframeRef.current?.contentDocument?.getSelection()?.removeAllRanges();
    }
  };

  const handleSubmitPageComment = async () => {
    const ok = await postComment({ scope: 'page', body: pageCommentBody });
    if (ok) setPageCommentBody('');
  };

  const handleSubmitReply = async (threadId: string) => {
    const body = replyDrafts[threadId] ?? '';
    const ok = await postComment({ parentId: threadId, scope: 'page', body });
    if (ok) {
      setReplyDrafts((prev) => ({ ...prev, [threadId]: '' }));
      setOpenReplyFor(null);
    }
  };

  const handleResolve = async (thread: CommentThread) => {
    const resolved = thread.status !== 'resolved';
    try {
      const body = isGuest
        ? { resolved, actorName: guestName.trim() || undefined }
        : { action: 'resolve', resolved };
      const res = await fetch(`${apiBase}/comments/${thread.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { comments?: CommentThread[]; error?: string };
      if (!res.ok) {
        notify(data.error || 'Không cập nhật được trạng thái.', 'err');
        return;
      }
      if (Array.isArray(data.comments)) setComments(data.comments);
      notify(resolved ? 'Đã đánh dấu xử lý xong.' : 'Đã mở lại góp ý.');
    } catch {
      notify('Lỗi kết nối khi cập nhật góp ý.', 'err');
    }
  };

  const handleArchive = async (thread: CommentThread) => {
    if (isGuest) return;
    try {
      const res = await fetch(`${apiBase}/comments/${thread.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'archive' }),
      });
      const data = (await res.json()) as { comments?: CommentThread[]; error?: string };
      if (!res.ok) {
        notify(data.error || 'Không xoá được góp ý.', 'err');
        return;
      }
      if (Array.isArray(data.comments)) setComments(data.comments);
      notify('Đã xoá góp ý.');
    } catch {
      notify('Lỗi kết nối khi xoá góp ý.', 'err');
    }
  };

  const handleSaveInlineHtml = async () => {
    const doc = iframeRef.current?.contentDocument;
    if (!doc) return;
    setSavingHtml(true);
    try {
      const cleanHtml = serializeCleanDocument(doc);
      const res = await fetch(`${apiBase}/save-html`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: ctx.title, html: cleanHtml }),
      });
      const data = (await res.json()) as { updatedAt?: string; error?: string };
      if (!res.ok) {
        notify(data.error || 'Không lưu được nội dung HTML.', 'err');
        return;
      }
      setDirtyEdits(0);
      setCtx((prev) => ({ ...prev, updatedAt: data.updatedAt ?? new Date().toISOString() }));
      notify(`Đã lưu & cập nhật trực tiếp lên /p/${ctx.slug}!`);
      setMode('view');
    } catch {
      notify('Lỗi kết nối khi lưu HTML.', 'err');
    } finally {
      setSavingHtml(false);
    }
  };

  const handleDownloadHtml = () => {
    const doc = iframeRef.current?.contentDocument;
    if (!doc) return;
    const cleanHtml = serializeCleanDocument(doc);
    const blob = new Blob([cleanHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ctx.slug}.html`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`Đã tải file ${ctx.slug}.html.`);
  };

  const handleCopyAiPrompt = async () => {
    const prompt = buildAiFeedbackPrompt(ctx.slug, ctx.title, comments);
    try {
      await navigator.clipboard.writeText(prompt);
      notify('Đã chép danh sách góp ý chuẩn cho AI (Claude / Cursor / Gemini)!');
    } catch {
      notify('Không thể truy cập clipboard trên trình duyệt này.', 'err');
    }
  };

  const handleCreateShareLink = async () => {
    if (!shareLabel.trim()) {
      notify('Nhập tên nhãn link (VD: Gửi khách / Team nội bộ).', 'err');
      return;
    }
    setCreatingShare(true);
    try {
      const res = await fetch(`${apiBase}/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: shareLabel.trim(), allowEdit: shareAllowEdit, ttlDays: shareTtlDays }),
      });
      const data = (await res.json()) as { url?: string; shareLinks?: ReviewLinkRow[]; error?: string };
      if (!res.ok) {
        notify(data.error || 'Không tạo được link review.', 'err');
        return;
      }
      if (data.url) setFreshShareUrl(data.url);
      if (Array.isArray(data.shareLinks)) setShareLinks(data.shareLinks);
      setShareLabel('');
      notify('Đã tạo link review bảo mật!');
    } catch {
      notify('Lỗi kết nối khi tạo link review.', 'err');
    } finally {
      setCreatingShare(false);
    }
  };

  const handleRevokeShareLink = async (id: string) => {
    try {
      const res = await fetch(`${apiBase}/share/${id}`, { method: 'DELETE' });
      const data = (await res.json()) as { shareLinks?: ReviewLinkRow[]; error?: string };
      if (!res.ok) {
        notify(data.error || 'Không thu hồi được link.', 'err');
        return;
      }
      if (Array.isArray(data.shareLinks)) setShareLinks(data.shareLinks);
      notify('Đã thu hồi link review.');
    } catch {
      notify('Lỗi kết nối khi thu hồi link.', 'err');
    }
  };

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-canvas text-ink">
      <header className="z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-white/95 px-3 py-2 backdrop-blur">
        <div className="flex min-w-0 items-center gap-2.5">
          {!isGuest ? (
            <Link
              href="/"
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-muted hover:text-ink"
            >
              ← Dashboard
            </Link>
          ) : (
            <span className="inline-flex items-center rounded-lg bg-accent px-2.5 py-1 text-xs font-bold text-white">
              {brandName} Review
            </span>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-sm font-semibold">{ctx.title}</h1>
              <span className="hidden rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-muted sm:inline">
                /p/{ctx.slug}
              </span>
              <span className="hidden rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 md:inline">
                ● Live
              </span>
            </div>
            {isGuest && ctx.shareLabel && <p className="text-[11px] text-muted">Link duyệt: {ctx.shareLabel}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="hidden items-center rounded-lg border border-line bg-canvas p-0.5 sm:flex">
            <button
              type="button"
              onClick={() => setViewport('desktop')}
              className={`rounded-md px-2 py-1 text-xs font-medium transition ${
                viewport === 'desktop' ? 'bg-white text-ink shadow-xs' : 'text-muted hover:text-ink'
              }`}
            >
              Desktop
            </button>
            <button
              type="button"
              onClick={() => setViewport('mobile')}
              className={`rounded-md px-2 py-1 text-xs font-medium transition ${
                viewport === 'mobile' ? 'bg-white text-ink shadow-xs' : 'text-muted hover:text-ink'
              }`}
            >
              Mobile
            </button>
          </div>

          {ctx.canComment && (
            <button
              type="button"
              onClick={() => setMode((m) => (m === 'pin' ? 'view' : 'pin'))}
              title="Bật chế độ ghim góp ý lên từng phần tử (Phím C)"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                mode === 'pin'
                  ? 'bg-accent text-white shadow-xs'
                  : 'border border-line bg-white text-ink hover:border-accent/50'
              }`}
            >
              <span>Ghim góp ý</span>
              <kbd className={`rounded px-1 text-[10px] ${mode === 'pin' ? 'bg-white/20 text-white' : 'bg-slate-100 text-muted'}`}>
                C
              </kbd>
            </button>
          )}

          {ctx.canEditHtml && (
            <button
              type="button"
              onClick={() => setMode((m) => (m === 'edit' ? 'view' : 'edit'))}
              title="Click trực tiếp vào chữ trên trang để sửa nhanh"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                mode === 'edit'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'border border-line bg-white text-ink hover:border-accent/50'
              }`}
            >
              <span>Sửa chữ trực tiếp</span>
            </button>
          )}

          {!isGuest && (
            <button
              type="button"
              onClick={handleCopyAiPrompt}
              title="Chép toàn bộ góp ý đang mở (kèm vị trí selector) để gửi AI"
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-canvas"
            >
              <span>✨</span>
              <span className="hidden md:inline">Copy cho AI</span>
            </button>
          )}

          {ctx.canShare && (
            <button
              type="button"
              onClick={() => {
                setFreshShareUrl(null);
                setShareOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-canvas"
            >
              <span>Chia sẻ</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSidebarOpen((o) => !o)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              sidebarOpen
                ? 'bg-indigo-50 text-accent ring-1 ring-accent/30'
                : 'border border-line bg-white text-ink'
            }`}
          >
            <span>Góp ý</span>
            <span className="rounded-full bg-accent px-1.5 text-[10px] font-bold text-white tabular-nums">
              {openCount}
            </span>
          </button>

          <a
            href={ctx.publicUrl}
            target="_blank"
            rel="noreferrer"
            className="hidden rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-medium text-muted hover:text-ink lg:inline-flex"
          >
            Mở gốc ↗
          </a>
        </div>
      </header>

      {mode === 'edit' && (
        <div className="z-20 flex flex-wrap items-center justify-between gap-2 border-b border-indigo-200 bg-indigo-50 px-4 py-2 text-xs text-indigo-950">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-2 w-2 rounded-full bg-accent" />
            <span>
              <strong>Chế độ sửa chữ trực tiếp:</strong> Click vào bất kỳ tiêu đề, đoạn văn, ô bảng hay nút nào để gõ sửa ngay.
              {dirtyEdits > 0 && <strong className="ml-1.5 text-emerald-700">({dirtyEdits} khối đã sửa)</strong>}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1 font-medium text-indigo-800 hover:bg-white/80"
            >
              Tải HTML
            </button>
            <button
              type="button"
              disabled={savingHtml}
              onClick={handleSaveInlineHtml}
              className="rounded-lg bg-accent px-3 py-1 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {savingHtml ? 'Đang lưu…' : 'Lưu lên link cũ'}
            </button>
            <button
              type="button"
              onClick={() => setMode('view')}
              className="rounded-lg px-2 py-1 font-medium text-indigo-700 hover:bg-white/60"
            >
              Xong
            </button>
          </div>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <div
          ref={stageRef}
          className={`relative flex min-w-0 flex-1 items-stretch justify-center overflow-hidden ${
            viewport === 'mobile' ? 'bg-slate-200 py-4' : 'bg-white'
          }`}
        >
          <iframe
            ref={iframeRef}
            src={ctx.iframeUrl}
            title={ctx.title}
            onLoad={() => setIframeLoaded(true)}
            className={`h-full border-0 bg-white transition-all ${
              viewport === 'mobile'
                ? 'w-[390px] max-w-full rounded-[28px] shadow-2xl ring-4 ring-black/10'
                : 'w-full'
            }`}
          />

          {mode === 'pin' && (
            <div className="pointer-events-auto absolute top-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-full bg-slate-900/95 px-4 py-2 text-xs text-white shadow-xl backdrop-blur">
              <span className="h-2 w-2 rounded-full bg-indigo-400" />
              <span>Click vào bất kỳ khối nào để ghim · Bôi đen chữ để trích dẫn</span>
              <span className="hidden text-white/50 sm:inline">· Esc để thoát</span>
              <button
                type="button"
                onClick={() => setMode('view')}
                className="rounded-full bg-white/15 px-2.5 py-0.5 font-semibold text-white hover:bg-white/25"
              >
                Xong
              </button>
            </div>
          )}

          {showPins &&
            pinPositions.map((p) =>
              p.visible ? (
                <button
                  key={p.thread.id}
                  type="button"
                  onClick={() => focusThread(p.thread)}
                  title={`${p.thread.authorName}: ${p.thread.body.slice(0, 80)}`}
                  style={{ left: `${p.x}px`, top: `${p.y}px` }}
                  className={`absolute z-20 flex h-7 min-w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full rounded-bl-sm px-1.5 text-xs font-bold text-white shadow-lg ring-2 ring-white transition-transform hover:scale-110 ${
                    activeThreadId === p.thread.id ? 'scale-115 bg-orange-600' : 'bg-orange-500'
                  }`}
                >
                  {p.index}
                </button>
              ) : null,
            )}

          {selectionPill && !draft && ctx.canComment && (
            <div
              style={{ left: `${selectionPill.x}px`, top: `${selectionPill.y}px` }}
              className="absolute z-30 flex -translate-x-1/2 items-center gap-2 rounded-full bg-slate-900 px-3 py-1.5 text-xs text-white shadow-xl"
            >
              <button
                type="button"
                onClick={() => {
                  const iframe = iframeRef.current;
                  const stage = stageRef.current;
                  if (!iframe || !stage) return;
                  const offsetX = iframe.getBoundingClientRect().left - stage.getBoundingClientRect().left;
                  const offsetY = iframe.getBoundingClientRect().top - stage.getBoundingClientRect().top;
                  openComposerAt('quote', selectionPill.anchor, selectionPill.x - offsetX, selectionPill.y - offsetY + 42);
                }}
                className="inline-flex items-center gap-1.5 font-semibold text-white hover:text-indigo-300"
              >
                <span>💬</span>
                <span>Góp ý</span>
              </button>
              <span className="text-white/40">|</span>
              <span className="text-[11px] text-white/70">hoặc gõ luôn</span>
            </div>
          )}

          {draft && (
            <div
              style={{ left: `${draft.x}px`, top: `${draft.y}px` }}
              className="absolute z-40 w-[340px] max-w-[calc(100%-24px)] rounded-2xl border border-white/10 bg-slate-900 p-3 text-white shadow-2xl"
            >
              <div className="relative mb-2 flex items-center justify-between gap-2 text-[11px]">
                <div className="flex min-w-0 items-center gap-1.5 text-white/80">
                  <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-orange-500 text-[10px]">
                    •
                  </span>
                  <span className="truncate font-medium">
                    {draft.scope === 'quote' && draft.anchor.quoteText
                      ? `Đoạn “${draft.anchor.quoteText.slice(0, 36)}${draft.anchor.quoteText.length > 36 ? '…' : ''}”`
                      : draft.scope === 'pin'
                        ? `Trên ${draft.anchor.elementLabel || 'khối này'}`
                        : 'Toàn bộ trang'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setScopeMenuOpen((o) => !o)}
                  className="shrink-0 rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-medium text-white/90 hover:bg-white/20"
                >
                  Đổi ▾
                </button>
                {scopeMenuOpen && (
                  <div className="absolute top-6 right-0 z-50 w-44 rounded-xl border border-white/15 bg-slate-800 p-1 text-xs shadow-xl">
                    {draft.baseScope === 'quote' && (
                      <button
                        type="button"
                        onClick={() => {
                          setDraft((d) => (d ? { ...d, scope: 'quote' } : null));
                          setScopeMenuOpen(false);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10"
                      >
                        <span>Chỉ đoạn chữ này</span>
                        {draft.scope === 'quote' && <span>✓</span>}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setDraft((d) => (d ? { ...d, scope: 'pin' } : null));
                        setScopeMenuOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10"
                    >
                      <span>Cả khối ({draft.anchor.elementLabel || 'block'})</span>
                      {draft.scope === 'pin' && <span>✓</span>}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDraft((d) => (d ? { ...d, scope: 'page' } : null));
                        setScopeMenuOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10"
                    >
                      <span>Toàn trang</span>
                      {draft.scope === 'page' && <span>✓</span>}
                    </button>
                  </div>
                )}
              </div>

              {draft.anchor.section && draft.scope !== 'page' && (
                <p className="mb-1.5 truncate text-[10px] text-white/50">Mục: {draft.anchor.section}</p>
              )}

              <textarea
                ref={composerInputRef}
                rows={3}
                value={draft.body}
                onChange={(e) => setDraft((d) => (d ? { ...d, body: e.target.value } : null))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSubmitDraft();
                  } else if (e.key === 'Escape') {
                    setDraft(null);
                  }
                }}
                placeholder="Nhập yêu cầu sửa cho vị trí này..."
                className="w-full resize-none rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs text-white placeholder:text-white/40 focus:border-indigo-400 focus:outline-none"
              />

              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-[10px] text-white/45">↵ gửi · Shift+↵ xuống dòng</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDraft(null)}
                    className="rounded-lg px-2 py-1 text-xs text-white/70 hover:bg-white/10"
                  >
                    Huỷ
                  </button>
                  <button
                    type="button"
                    disabled={submitting || !draft.body.trim()}
                    onClick={handleSubmitDraft}
                    className="rounded-lg bg-accent px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-600 disabled:opacity-40"
                  >
                    {submitting ? '…' : 'Gửi ↵'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {ctx.canComment && mode !== 'edit' && (
            <button
              type="button"
              onClick={() => setMode((m) => (m === 'pin' ? 'view' : 'pin'))}
              title={mode === 'pin' ? 'Tắt chế độ ghim (Esc)' : 'Bật ghim góp ý lên trang (C)'}
              className={`absolute right-4 bottom-4 z-20 flex h-11 w-11 items-center justify-center rounded-full shadow-lg transition-transform hover:scale-105 ${
                mode === 'pin'
                  ? 'bg-accent text-white ring-4 ring-accent/25'
                  : 'bg-slate-900 text-white hover:bg-accent'
              }`}
            >
              <span className="text-base">{mode === 'pin' ? '✕' : '📍'}</span>
            </button>
          )}
        </div>

        {sidebarOpen && (
          <aside className="z-20 flex w-full max-w-[380px] shrink-0 flex-col border-l border-line bg-white">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold">Góp ý ({openCount})</h2>
                {comments.length > openCount && (
                  <span className="text-xs text-muted">· {comments.length - openCount} đã xong</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void refreshComments()}
                  title="Tải lại danh sách góp ý"
                  className="rounded-md px-1.5 py-1 text-xs text-muted hover:bg-canvas hover:text-ink"
                >
                  ↻
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  className="rounded-md px-1.5 py-1 text-xs text-muted hover:bg-canvas hover:text-ink"
                >
                  ✕
                </button>
              </div>
            </div>

            {isGuest && (
              <div className="border-b border-line bg-canvas px-4 py-2.5">
                <label className="block text-[11px] font-medium text-muted">Tên hiển thị của bạn khi góp ý</label>
                <input
                  type="text"
                  value={guestName}
                  onChange={(e) => persistGuestName(e.target.value)}
                  placeholder="VD: Minh Anh (Brand Manager)..."
                  className="mt-1 w-full rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs focus:border-accent focus:outline-none"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2 text-xs">
              <div className="flex items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-muted">
                  <input
                    type="checkbox"
                    checked={hideResolved}
                    onChange={(e) => setHideResolved(e.target.checked)}
                    className="rounded accent-accent"
                  />
                  <span>Ẩn đã xong</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-muted">
                  <input
                    type="checkbox"
                    checked={showPins}
                    onChange={(e) => setShowPins(e.target.checked)}
                    className="rounded accent-accent"
                  />
                  <span>Hiện ghim</span>
                </label>
              </div>
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="rounded-md border border-line bg-white px-2 py-1 text-[11px] text-ink"
              >
                <option value="position">Theo vị trí trang</option>
                <option value="latest">Mới cập nhật</option>
              </select>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
              {visibleThreads.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-line bg-canvas p-6 text-center">
                  <p className="text-sm font-semibold text-ink">Chưa có góp ý nào</p>
                  <p className="mt-1 text-xs text-muted">
                    Bấm <strong>Ghim góp ý (phím C)</strong> rồi click bất kỳ khối nào, hoặc <strong>bôi đen chữ</strong> trực tiếp trên trang để để lại yêu cầu sửa.
                  </p>
                  {ctx.canComment && (
                    <button
                      type="button"
                      onClick={() => setMode('pin')}
                      className="mt-3 rounded-xl bg-accent px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      Bắt đầu ghim góp ý
                    </button>
                  )}
                </div>
              ) : (
                visibleThreads.map((thread) => {
                  const num = threadNumberMap.get(thread.id);
                  const isActive = activeThreadId === thread.id;
                  const isResolved = thread.status === 'resolved';
                  return (
                    <div
                      key={thread.id}
                      onClick={() => focusThread(thread)}
                      className={`cursor-pointer rounded-2xl border p-3 transition ${
                        isActive
                          ? 'border-accent bg-indigo-50/40 shadow-xs'
                          : isResolved
                            ? 'border-line bg-canvas opacity-75 hover:opacity-100'
                            : 'border-line bg-white hover:border-accent/45'
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          {num ? (
                            <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-orange-500 px-1 text-[11px] font-bold text-white">
                              {num}
                            </span>
                          ) : (
                            <span className="inline-flex h-5 shrink-0 items-center rounded-md bg-slate-100 px-1.5 text-[10px] font-semibold text-muted">
                              {COMMENT_SCOPE_LABEL[thread.scope]}
                            </span>
                          )}
                          <span className="truncate text-[11px] font-medium text-muted">
                            {thread.anchor.elementLabel || (thread.scope === 'page' ? 'Toàn trang' : 'Khối nội dung')}
                            {thread.anchor.section ? ` · ${thread.anchor.section}` : ''}
                          </span>
                        </div>
                        <span className="shrink-0 text-[10px] text-muted">{relativeTimeVi(thread.createdAt)}</span>
                      </div>

                      {thread.anchor.quoteText && (
                        <blockquote className="mb-2 border-l-2 border-accent bg-indigo-50/70 px-2.5 py-1 text-[11px] text-indigo-950 italic">
                          “{thread.anchor.quoteText.slice(0, 160)}
                          {thread.anchor.quoteText.length > 160 ? '…' : ''}”
                        </blockquote>
                      )}

                      <AuthorBadge kind={thread.authorKind} name={thread.authorName} />
                      <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-ink">{thread.body}</p>

                      {isResolved && (
                        <div className="mt-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-800">
                          ✓ Đã xử lý{thread.resolvedByName ? ` bởi ${thread.resolvedByName}` : ''}
                          {thread.resolutionNote ? `: ${thread.resolutionNote}` : ''}
                        </div>
                      )}

                      {thread.replies.length > 0 && (
                        <div className="mt-2.5 space-y-2 border-l-2 border-line pl-2.5">
                          {thread.replies.map((r) => (
                            <div key={r.id}>
                              <div className="flex items-center justify-between gap-2">
                                <AuthorBadge kind={r.authorKind} name={r.authorName} />
                                <span className="text-[10px] text-muted">{relativeTimeVi(r.createdAt)}</span>
                              </div>
                              <p className="mt-0.5 whitespace-pre-wrap text-xs text-ink/90">{r.body}</p>
                            </div>
                          ))}
                        </div>
                      )}

                      <div
                        className="mt-2.5 flex items-center justify-between gap-2 border-t border-line/60 pt-2 text-[11px]"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center gap-3">
                          {ctx.canComment && (
                            <button
                              type="button"
                              onClick={() => setOpenReplyFor((cur) => (cur === thread.id ? null : thread.id))}
                              className="font-medium text-muted hover:text-accent"
                            >
                              Trả lời
                            </button>
                          )}
                          {ctx.canResolve && (
                            <button
                              type="button"
                              onClick={() => void handleResolve(thread)}
                              className={`font-medium ${
                                isResolved ? 'text-amber-700 hover:underline' : 'text-emerald-700 hover:underline'
                              }`}
                            >
                              {isResolved ? 'Mở lại' : '✓ Xong'}
                            </button>
                          )}
                        </div>
                        {ctx.canArchive && (
                          <button
                            type="button"
                            onClick={() => void handleArchive(thread)}
                            className="text-muted hover:text-danger"
                          >
                            Xoá
                          </button>
                        )}
                      </div>

                      {openReplyFor === thread.id && (
                        <div className="mt-2 flex gap-1.5" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="text"
                            value={replyDrafts[thread.id] ?? ''}
                            onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [thread.id]: e.target.value }))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleSubmitReply(thread.id);
                              }
                            }}
                            placeholder="Viết phản hồi..."
                            className="min-w-0 flex-1 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs focus:border-accent focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={submitting || !(replyDrafts[thread.id] ?? '').trim()}
                            onClick={() => void handleSubmitReply(thread.id)}
                            className="rounded-lg bg-accent px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                          >
                            Gửi
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {ctx.canComment && (
              <div className="space-y-2 border-t border-line bg-canvas p-3">
                <div className="flex items-end gap-2">
                  <textarea
                    rows={2}
                    value={pageCommentBody}
                    onChange={(e) => setPageCommentBody(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSubmitPageComment();
                      }
                    }}
                    placeholder="Góp ý chung cho toàn trang... (Enter để gửi)"
                    className="min-w-0 flex-1 resize-none rounded-xl border border-line bg-white px-3 py-2 text-xs focus:border-accent focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={submitting || !pageCommentBody.trim()}
                    onClick={() => void handleSubmitPageComment()}
                    className="rounded-xl bg-accent px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
                  >
                    Gửi
                  </button>
                </div>
                {!isGuest && (
                  <button
                    type="button"
                    onClick={handleCopyAiPrompt}
                    className="w-full rounded-xl bg-indigo-600 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
                  >
                    ✨ Copy {openCount > 0 ? `${openCount} ` : ''}góp ý thành Prompt AI
                  </button>
                )}
              </div>
            )}
          </aside>
        )}
      </div>

      {shareOpen && ctx.canShare && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
          onClick={() => setShareOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-line bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Chia sẻ link review cho team / khách hàng</h3>
              <button
                type="button"
                onClick={() => setShareOpen(false)}
                className="rounded-lg px-2 py-1 text-sm text-muted hover:bg-canvas"
              >
                ✕
              </button>
            </div>
            <p className="mt-1 text-xs text-muted">
              Người nhận link mở trực tiếp giao diện ghim góp ý mà không cần đăng nhập. Link gốc gửi khách (
              <code className="rounded bg-canvas px-1">/p/{ctx.slug}</code>) vẫn hoàn toàn sạch, không hiện góp ý.
            </p>

            <div className="mt-4 space-y-3 rounded-xl border border-line bg-canvas p-3.5">
              <div>
                <label className="block text-xs font-medium text-ink">Tên người / nhóm duyệt</label>
                <input
                  type="text"
                  value={shareLabel}
                  onChange={(e) => setShareLabel(e.target.value)}
                  placeholder="VD: Chị Linh (Nexa Coffee) / Team Account duyệt"
                  className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-xs focus:border-accent focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={shareAllowEdit}
                    onChange={(e) => setShareAllowEdit(e.target.checked)}
                    className="rounded accent-accent"
                  />
                  <span>Cho phép sửa chữ trực tiếp (nội bộ)</span>
                </label>
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-muted">Hiệu lực:</span>
                  <select
                    value={shareTtlDays}
                    onChange={(e) => setShareTtlDays(Number(e.target.value))}
                    className="rounded-lg border border-line bg-white px-2 py-1 text-xs"
                  >
                    <option value={7}>7 ngày</option>
                    <option value={14}>14 ngày</option>
                    <option value={30}>30 ngày</option>
                  </select>
                </div>
              </div>
              <button
                type="button"
                disabled={creatingShare || !shareLabel.trim()}
                onClick={() => void handleCreateShareLink()}
                className="w-full rounded-xl bg-accent py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
              >
                {creatingShare ? 'Đang tạo link…' : 'Tạo link review bảo mật'}
              </button>
            </div>

            {freshShareUrl && (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-xs font-semibold text-emerald-800">
                  Link mới (chỉ hiện đầy đủ một lần — hãy chép ngay):
                </p>
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={freshShareUrl}
                    className="min-w-0 flex-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 font-mono text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(freshShareUrl);
                      notify('Đã chép link review!');
                    }}
                    className="shrink-0 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    Chép
                  </button>
                </div>
              </div>
            )}

            {shareLinks.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-semibold text-ink">Link đang hoạt động ({shareLinks.length})</p>
                <div className="mt-2 max-h-44 space-y-1.5 overflow-y-auto">
                  {shareLinks.map((l) => (
                    <div
                      key={l.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-line px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-ink">{l.label}</p>
                        <p className="text-[11px] text-muted">
                          {l.allowEdit ? 'Góp ý + Sửa chữ' : 'Chỉ góp ý'} · Hết hạn{' '}
                          {new Date(l.expiresAt).toLocaleDateString('vi-VN')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRevokeShareLink(l.id)}
                        className="shrink-0 rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50"
                      >
                        Thu hồi
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {toast && (
        <div
          className={`fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full px-4 py-2 text-xs font-medium text-white shadow-xl ${
            toast.tone === 'err' ? 'bg-danger' : toast.tone === 'info' ? 'bg-accent' : 'bg-slate-900'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
