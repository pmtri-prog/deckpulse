// Pure browser DOM helpers for inspecting, anchoring, highlighting, and inline-editing
// same-origin HTML inside the DeckPulse Review Studio iframe.
import { type CommentAnchor, stripReviewArtifacts } from './schemas';

export const REVIEW_STYLE_ID = '__dp_review_style';

const TAG_LABELS: Record<string, string> = {
  h1: 'Tiêu đề chính',
  h2: 'Tiêu đề mục',
  h3: 'Tiêu đề phụ',
  h4: 'Tiêu đề nhỏ',
  h5: 'Tiêu đề nhỏ',
  h6: 'Tiêu đề nhỏ',
  p: 'Đoạn văn',
  li: 'Mục danh sách',
  ul: 'Danh sách',
  ol: 'Danh sách',
  table: 'Bảng số liệu',
  tr: 'Dòng bảng',
  td: 'Ô bảng',
  th: 'Tiêu đề cột',
  button: 'Nút bấm',
  a: 'Liên kết / Nút',
  img: 'Hình ảnh',
  svg: 'Biểu đồ / Icon',
  figure: 'Khung ảnh',
  figcaption: 'Chú thích ảnh',
  blockquote: 'Trích dẫn',
  section: 'Khu vực',
  article: 'Thẻ nội dung',
  header: 'Phần đầu trang',
  footer: 'Chân trang',
  nav: 'Thanh điều hướng',
  form: 'Biểu mẫu',
  input: 'Ô nhập liệu',
  label: 'Nhãn',
  span: 'Đoạn chữ',
  div: 'Khối nội dung',
};

const INLINE_WRAPPER_TAGS = new Set(['strong', 'em', 'b', 'i', 'u', 'small', 'mark', 'sub', 'sup', 'br']);

export function elementLabelFor(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const custom = el.getAttribute('data-review-label') || el.getAttribute('data-track-section');
  if (custom?.trim()) return custom.trim().slice(0, 60);
  if (tag === 'div') {
    const cls = (el.getAttribute('class') ?? '').toLowerCase();
    if (cls.includes('card')) return 'Thẻ nội dung';
    if (cls.includes('kpi') || cls.includes('stat') || cls.includes('metric')) return 'Chỉ số KPI';
    if (cls.includes('hero')) return 'Khối Hero';
    if (cls.includes('cta')) return 'Khối CTA';
    if (cls.includes('badge') || cls.includes('pill') || cls.includes('tag')) return 'Nhãn / Badge';
  }
  return TAG_LABELS[tag] ?? `Khối <${tag}>`;
}

export function pickMeaningfulTarget(raw: EventTarget | null, doc: Document): HTMLElement | null {
  if (!raw || !(raw instanceof doc.defaultView!.Node)) return null;
  let el: Element | null = raw instanceof doc.defaultView!.Element ? raw : raw.parentElement;
  while (el && el !== doc.body && el !== doc.documentElement) {
    if (el.hasAttribute('data-dp-review-ui')) return null;
    const tag = el.tagName.toLowerCase();
    if (INLINE_WRAPPER_TAGS.has(tag)) {
      el = el.parentElement;
      continue;
    }
    if (
      tag === 'span' &&
      el.parentElement &&
      ['p', 'h1', 'h2', 'h3', 'h4', 'li', 'td', 'th', 'button', 'a'].includes(el.parentElement.tagName.toLowerCase())
    ) {
      const parentText = (el.parentElement.textContent ?? '').trim();
      const selfText = (el.textContent ?? '').trim();
      if (selfText.length < 30 && parentText.length < 240) {
        el = el.parentElement;
        continue;
      }
    }
    return el as HTMLElement;
  }
  return null;
}

function escapeCssIdent(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(value);
  return value.replace(/([^\w-])/g, '\\$1');
}

export function buildCssSelector(el: Element, doc: Document): string {
  const reviewId = el.getAttribute('data-review-id');
  if (reviewId) return `[data-review-id="${reviewId.replace(/"/g, '\\"')}"]`;

  if (el.id && /^[a-zA-Z][\w-]{0,80}$/.test(el.id)) {
    const byId = `#${escapeCssIdent(el.id)}`;
    if (doc.querySelectorAll(byId).length === 1) return byId;
  }

  const parts: string[] = [];
  let cur: Element | null = el;
  while (cur && cur !== doc.body && cur !== doc.documentElement && parts.length < 7) {
    const curReviewId = cur.getAttribute('data-review-id');
    if (curReviewId) {
      parts.unshift(`[data-review-id="${curReviewId.replace(/"/g, '\\"')}"]`);
      break;
    }
    if (cur.id && /^[a-zA-Z][\w-]{0,80}$/.test(cur.id)) {
      parts.unshift(`#${escapeCssIdent(cur.id)}`);
      break;
    }
    const tag = cur.tagName.toLowerCase();
    const parent: Element | null = cur.parentElement;
    if (!parent) {
      parts.unshift(tag);
      break;
    }
    const sameTagSiblings = Array.from(parent.children).filter((c) => c.tagName === cur!.tagName);
    if (sameTagSiblings.length === 1) {
      parts.unshift(tag);
    } else {
      const idx = sameTagSiblings.indexOf(cur) + 1;
      parts.unshift(`${tag}:nth-of-type(${idx})`);
    }
    cur = parent;
  }
  return parts.join(' > ').slice(0, 500);
}

export function findSectionLabel(el: Element): string | undefined {
  let cur: Element | null = el;
  while (cur) {
    const track = cur.getAttribute('data-track-section') || cur.getAttribute('data-section');
    if (track?.trim()) return track.trim().slice(0, 150);
    const tag = cur.tagName.toLowerCase();
    if (tag === 'section' || tag === 'header' || tag === 'footer' || tag === 'article') {
      const heading = cur.querySelector('h1, h2, h3');
      const headingText = heading?.textContent?.replace(/\s+/g, ' ').trim();
      if (headingText) return headingText.slice(0, 150);
    }
    cur = cur.parentElement;
  }
  return undefined;
}

function cleanTextExcerpt(text: string | null | undefined, max = 360): string | undefined {
  const cleaned = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return undefined;
  return cleaned.length > max ? `${cleaned.slice(0, max - 1)}…` : cleaned;
}

export function capturePinAnchor(el: HTMLElement, doc: Document, clientX: number, clientY: number): CommentAnchor {
  const rect = el.getBoundingClientRect();
  const win = doc.defaultView;
  const scrollY = win?.scrollY ?? 0;
  const posX = rect.width > 0 ? Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) : 0.5;
  const posY = rect.height > 0 ? Math.min(1, Math.max(0, (clientY - rect.top) / rect.height)) : 0.5;

  return {
    selector: buildCssSelector(el, doc),
    reviewId: el.getAttribute('data-review-id') || el.id || undefined,
    tag: el.tagName.toLowerCase(),
    elementLabel: elementLabelFor(el),
    section: findSectionLabel(el),
    blockText: cleanTextExcerpt(el.innerText || el.textContent, 500),
    posX: Number(posX.toFixed(3)),
    posY: Number(posY.toFixed(3)),
    docY: Math.max(0, Math.round(rect.top + scrollY)),
  };
}

export type CapturedSelection = {
  anchor: CommentAnchor;
  rect: { left: number; top: number; width: number; height: number };
};

export function captureSelectionAnchor(doc: Document): CapturedSelection | null {
  const sel = doc.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  const quoteText = sel.toString().replace(/\s+/g, ' ').trim();
  if (quoteText.length < 2) return null;

  const range = sel.getRangeAt(0);
  const rect = range.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;

  const commonNode = range.commonAncestorContainer;
  const containerEl = pickMeaningfulTarget(commonNode, doc);
  if (!containerEl) return null;

  const fullBlock = (containerEl.textContent ?? '').replace(/\s+/g, ' ').trim();
  const idx = fullBlock.indexOf(quoteText);
  const prefix = idx > 0 ? fullBlock.slice(Math.max(0, idx - 60), idx).trim() : undefined;
  const suffix = idx >= 0 ? fullBlock.slice(idx + quoteText.length, idx + quoteText.length + 60).trim() : undefined;

  const elRect = containerEl.getBoundingClientRect();
  const scrollY = doc.defaultView?.scrollY ?? 0;
  const posX = elRect.width > 0 ? Math.min(1, Math.max(0, (rect.left + rect.width / 2 - elRect.left) / elRect.width)) : 0.5;
  const posY = elRect.height > 0 ? Math.min(1, Math.max(0, (rect.top + rect.height / 2 - elRect.top) / elRect.height)) : 0.5;

  return {
    anchor: {
      selector: buildCssSelector(containerEl, doc),
      reviewId: containerEl.getAttribute('data-review-id') || containerEl.id || undefined,
      tag: containerEl.tagName.toLowerCase(),
      elementLabel: elementLabelFor(containerEl),
      section: findSectionLabel(containerEl),
      quoteText: quoteText.slice(0, 580),
      prefix: prefix?.slice(0, 140),
      suffix: suffix?.slice(0, 140),
      blockText: cleanTextExcerpt(fullBlock, 500),
      posX: Number(posX.toFixed(3)),
      posY: Number(posY.toFixed(3)),
      docY: Math.max(0, Math.round(rect.top + scrollY)),
    },
    rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
  };
}

export function resolveAnchorElement(doc: Document, anchor: CommentAnchor): HTMLElement | null {
  if (anchor.reviewId) {
    try {
      const byReview = doc.querySelector(`[data-review-id="${anchor.reviewId.replace(/"/g, '\\"')}"]`);
      if (byReview instanceof doc.defaultView!.HTMLElement) return byReview;
      const byId = doc.getElementById(anchor.reviewId);
      if (byId) return byId;
    } catch {
      // ignore invalid selector
    }
  }

  if (anchor.selector) {
    try {
      const found = doc.querySelector(anchor.selector);
      if (found instanceof doc.defaultView!.HTMLElement) return found;
    } catch {
      // ignore invalid selector
    }
  }

  const needle = (anchor.quoteText || anchor.blockText || '').replace(/\s+/g, ' ').trim().slice(0, 64).toLowerCase();
  if (needle.length >= 6) {
    const candidates = doc.querySelectorAll('h1,h2,h3,h4,p,li,td,th,button,a,figcaption,blockquote,div,section');
    let best: HTMLElement | null = null;
    let bestLen = Infinity;
    for (const node of Array.from(candidates)) {
      const txt = (node.textContent ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (txt.includes(needle) && txt.length < bestLen) {
        best = node as HTMLElement;
        bestLen = txt.length;
      }
    }
    if (best) return best;
  }

  return null;
}

export function injectOverlayStyles(doc: Document): void {
  if (doc.getElementById(REVIEW_STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = REVIEW_STYLE_ID;
  style.textContent = `
    [data-dp-hover] {
      outline: 2px dashed #4f46e5 !important;
      outline-offset: 2px !important;
      position: relative !important;
      cursor: crosshair !important;
    }
    [data-dp-hover]::before {
      content: attr(data-dp-hover);
      position: absolute;
      top: -22px;
      left: -2px;
      z-index: 2147483640;
      background: #4f46e5;
      color: #ffffff;
      font: 600 11px/1.2 system-ui, -apple-system, sans-serif;
      padding: 3px 7px;
      border-radius: 6px;
      pointer-events: none;
      white-space: nowrap;
      box-shadow: 0 4px 12px rgba(79, 70, 229, 0.35);
    }
    [data-dp-active="1"] {
      outline: 2px solid #4f46e5 !important;
      outline-offset: 3px !important;
      background-color: rgba(79, 70, 229, 0.08) !important;
      transition: background-color 0.25s ease, outline-color 0.25s ease !important;
    }
    [data-dp-editable="1"] {
      outline: 1.5px dashed rgba(79, 70, 229, 0.45) !important;
      outline-offset: 2px !important;
      border-radius: 4px;
      cursor: text !important;
    }
    [data-dp-editable="1"]:focus {
      outline: 2px solid #4f46e5 !important;
      background-color: rgba(79, 70, 229, 0.07) !important;
    }
    [data-dp-edited="1"] {
      box-shadow: 0 0 0 2px rgba(16, 185, 129, 0.55) !important;
    }
  `;
  (doc.head || doc.documentElement).appendChild(style);
}

const EDITABLE_SELECTOR = 'h1, h2, h3, h4, h5, h6, p, li, td, th, figcaption, blockquote, dt, dd, label, a, button';

function isLeafEditable(el: HTMLElement): boolean {
  if (el.hasAttribute('data-dp-review-ui')) return false;
  if (el.closest('script, style, svg, noscript')) return false;
  const text = (el.textContent ?? '').trim();
  if (!text) return false;
  if (el.querySelector('h1, h2, h3, h4, h5, h6, p, ul, ol, table, section, article')) return false;
  return true;
}

export function enableInlineEditing(
  doc: Document,
  onDirty: (editCount: number) => void,
): () => void {
  const editedNodes = new Set<HTMLElement>();
  const targets: HTMLElement[] = [];

  for (const node of Array.from(doc.querySelectorAll(EDITABLE_SELECTOR))) {
    const el = node as HTMLElement;
    if (!isLeafEditable(el)) continue;
    el.setAttribute('contenteditable', 'true');
    el.setAttribute('data-dp-editable', '1');
    targets.push(el);
  }

  const handleInput = (e: Event) => {
    const t = e.target as HTMLElement | null;
    if (t && t.getAttribute('data-dp-editable') === '1') {
      t.setAttribute('data-dp-edited', '1');
      editedNodes.add(t);
      onDirty(editedNodes.size);
    }
  };

  const preventNav = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    const linkOrBtn = target?.closest('a, button');
    if (linkOrBtn) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  doc.addEventListener('input', handleInput, true);
  doc.addEventListener('click', preventNav, true);

  return () => {
    doc.removeEventListener('input', handleInput, true);
    doc.removeEventListener('click', preventNav, true);
    for (const el of targets) {
      el.removeAttribute('contenteditable');
      el.removeAttribute('data-dp-editable');
      el.removeAttribute('data-dp-edited');
    }
  };
}

export function serializeCleanDocument(doc: Document): string {
  const clone = doc.documentElement.cloneNode(true) as HTMLElement;
  clone.querySelector(`#${REVIEW_STYLE_ID}`)?.remove();
  for (const el of Array.from(clone.querySelectorAll('[data-dp-review-ui]'))) {
    el.remove();
  }
  for (const el of Array.from(
    clone.querySelectorAll('[contenteditable], [data-dp-editable], [data-dp-hover], [data-dp-active], [data-dp-edited]'),
  )) {
    el.removeAttribute('contenteditable');
    el.removeAttribute('data-dp-editable');
    el.removeAttribute('data-dp-hover');
    el.removeAttribute('data-dp-active');
    el.removeAttribute('data-dp-edited');
  }
  const raw = `<!DOCTYPE html>\n${clone.outerHTML}`;
  return stripReviewArtifacts(raw);
}
