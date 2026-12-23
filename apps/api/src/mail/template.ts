import { formatText } from '@huellas/shared';

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

/** A link with the words around it, for texts that do not name it themselves. */
export interface EmailLink {
  url: string;
  label: string;
}

export interface EmailParts {
  /** Our own texts, with `{placeholders}`. */
  title: string;
  body: string;
  /** Values for the placeholders. Anything typed by a person is escaped. */
  values: Record<string, string | number>;
  link?: EmailLink;
  /** Our own photos, after the body. */
  images?: EmailLink[];
  footer: string;
}

const MAX_VALUE_LENGTH = 500;
const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => ENTITIES[character]!);
}

// Line breaks and other control characters could forge headers or whole paragraphs.
function clean(value: string | number): string {
  return String(value)
    .replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ')
    .slice(0, MAX_VALUE_LENGTH);
}

/** A name that had to be replaced by words may start a sentence. */
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const anchor = (url: string) => `<a href="${escapeHtml(url)}">${escapeHtml(url)}</a>`;

/**
 * Plain text and the simplest HTML; the visual design comes later. A `link` value
 * fills the `{link}` of a text; otherwise the link follows the body.
 */
export function renderEmail({
  title,
  body,
  values,
  link,
  images = [],
  footer,
}: EmailParts): EmailContent {
  const inline = body.includes('{link}');
  const plain: Record<string, string> = {};
  const markup: Record<string, string> = {};
  for (const [name, value] of Object.entries(values)) {
    plain[name] = clean(value);
    markup[name] = escapeHtml(plain[name]);
  }
  if (inline) {
    if (!link) throw new Error('The text needs a link');
    plain.link = link.url;
    markup.link = anchor(link.url);
  }

  const after = link && !inline ? link : undefined;
  const text = [
    capitalize(formatText(body, plain)),
    after && `${after.label}: ${after.url}`,
    ...images.map(({ url, label }) => `${label}: ${url}`),
    formatText(footer, plain),
  ];
  const paragraphs = [
    capitalize(formatText(escapeHtml(body), markup)),
    after && `<a href="${escapeHtml(after.url)}">${escapeHtml(after.label)}</a>`,
    ...images.map(
      ({ url, label }) =>
        `<img src="${escapeHtml(url)}" alt="${escapeHtml(label)}" style="max-width:100%">`,
    ),
    formatText(escapeHtml(footer), markup),
  ];

  return {
    subject: capitalize(formatText(title, plain)),
    text: text.filter(Boolean).join('\n\n'),
    html: [
      '<!doctype html>',
      '<html lang="es"><head><meta charset="utf-8"></head><body>',
      ...paragraphs.filter(Boolean).map((paragraph) => `<p>${paragraph}</p>`),
      '</body></html>',
    ].join('\n'),
  };
}
