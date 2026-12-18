import { describe, expect, it } from 'vitest';

import {
  buildAiFeedbackPrompt,
  buildEmailDraft,
  buildPageUrl,
  computeEngagement,
  injectTracker,
  slugifySlug,
  stripReviewArtifacts,
} from './schemas';

describe('slugifySlug', () => {
  it('converts Vietnamese filenames and accents cleanly', () => {
    expect(slugifySlug('Báo giá Tết 2027 — Đề xuất.html')).toBe('bao-gia-tet-2027-de-xuat');
    expect(slugifySlug('  Proposal_Nexa_Coffee.HTM ')).toBe('proposal-nexa-coffee');
  });
});

describe('injectTracker', () => {
  it('injects noindex meta and single /t.js tag without duplicating', () => {
    const raw = '<!DOCTYPE html><html><head><title>Demo</title></head><body><h1>Hello</h1></body></html>';
    const first = injectTracker(raw, 'nexa-tet');
    expect(first).toContain('<meta name="robots" content="noindex,nofollow">');
    expect(first).toContain('<script src="/t.js" data-slug="nexa-tet" defer></script>');

    const second = injectTracker(first, 'nexa-tet-v2');
    expect(second.match(/\/t\.js/g)?.length).toBe(1);
    expect(second).toContain('data-slug="nexa-tet-v2"');
  });
});

describe('stripReviewArtifacts', () => {
  it('removes injected review styles, contenteditable, and highlight attributes', () => {
    const dirty =
      '<html><head><style id="__dp_review_style">.x{color:red}</style></head>' +
      '<body><h1 contenteditable="true" data-dp-editable="1" data-dp-edited="1">Giá <mark data-dp-quote="1">185tr</mark></h1>' +
      '<div data-dp-review-ui="1">overlay</div></body></html>';
    const clean = stripReviewArtifacts(dirty);
    expect(clean).not.toContain('__dp_review_style');
    expect(clean).not.toContain('contenteditable');
    expect(clean).not.toContain('data-dp-editable');
    expect(clean).not.toContain('data-dp-review-ui');
    expect(clean).toContain('<h1>Giá 185tr</h1>');
  });
});

describe('computeEngagement', () => {
  it('returns cold when unopened', () => {
    const res = computeEngagement({
      sessions: 0,
      uniqueVisitors: 0,
      maxActiveSec: 0,
      totalActiveSec: 0,
      maxScrollPct: 0,
      interactions: 0,
      ctaClicks: 0,
    });
    expect(res.heat).toBe('cold');
    expect(res.forwarded).toBe(false);
    expect(res.score).toBe(0);
  });

  it('flags forwarded links (2+ unique visitors) and scores hot leads high', () => {
    const res = computeEngagement({
      sessions: 5,
      uniqueVisitors: 3,
      maxActiveSec: 180,
      totalActiveSec: 320,
      maxScrollPct: 95,
      interactions: 4,
      ctaClicks: 1,
    });
    expect(res.forwarded).toBe(true);
    expect(res.heat).toBe('hot');
    expect(res.score).toBe(100);
  });
});

describe('buildPageUrl & buildEmailDraft', () => {
  it('builds tracking URL and Vietnamese B2B email draft', () => {
    const url = buildPageUrl('https://pitch.agency.vn/', 'nexa-tet', 'linh01');
    expect(url).toBe('https://pitch.agency.vn/p/nexa-tet?k=linh01');

    const draft = buildEmailDraft({
      recipient: 'Chị Linh',
      recipientEmail: 'linh@nexa.vn',
      itemTitle: 'Proposal Tết 2027',
      kind: 'proposal',
      url,
      brandName: 'Nova Agency',
      brandSignature: 'Tuấn — Nova Agency',
    });
    expect(draft.to).toBe('linh@nexa.vn');
    expect(draft.subject).toContain('Nova Agency');
    expect(draft.body).toContain(url);
    expect(draft.mailtoHref).toContain('mailto:linh@nexa.vn');
  });
});

describe('buildAiFeedbackPrompt', () => {
  it('formats open comments with selector and quote context', () => {
    const prompt = buildAiFeedbackPrompt('nexa-tet', 'Proposal Tết 2027', [
      {
        id: '1',
        slug: 'nexa-tet',
        scope: 'quote',
        anchor: {
          selector: 'h1',
          elementLabel: 'Tiêu đề chính',
          section: 'Hero',
          quoteText: 'Chiến dịch Tết',
        },
        body: 'Thêm KPI 2 triệu lượt tiếp cận',
        authorKind: 'guest',
        authorName: 'Minh Anh',
        status: 'open',
        resolvedAt: null,
        resolvedByName: null,
        resolutionNote: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        replies: [],
      },
    ]);
    expect(prompt).toContain('selector: `h1`');
    expect(prompt).toContain('Chiến dịch Tết');
    expect(prompt).toContain('Thêm KPI 2 triệu lượt tiếp cận');
  });
});
