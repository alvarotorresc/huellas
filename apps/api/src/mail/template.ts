// Every email of the product is one layout put together from parts. The words are
// our own, with `{placeholders}`; whatever fills them is data, and it is cleaned
// and escaped on its way in. No markup is ever built from what somebody typed.
import { appConfig, formatText } from '@huellas/shared';
import { FRAME_TEXTS } from './texts.es.js';

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

export type Tone = 'seen' | 'found' | 'urgent' | 'home';
export type Banner = 'home' | 'thanks' | 'adopted';
export type Role = 'shelters' | 'admin';
export type Values = Record<string, string | number>;

export interface EmailPhoto {
  url: string;
  alt: string;
  /** Narrower than the column, for a photo that is taller than it is wide. */
  width?: number;
}

export interface EmailParts {
  subject: string;
  /** What a mailbox shows next to the subject. */
  preview: string;
  /** A state or an urgency, said in words and with its colour. */
  tag?: { tone: Tone; label: string };
  banner?: Banner;
  heading: string;
  /** `**…**` is emphasis. */
  paragraphs: string[];
  /** One to type, shown large. It is data, not a template. */
  code?: string;
  photos?: EmailPhoto[];
  button?: { label: string; url: string; secondary?: boolean };
  /** Pairs of what it is and what is known. */
  facts?: [label: string, value: string][];
  warning?: string;
  /** After the button. An address is shown in full. */
  notes?: (string | { url: string })[];
  link?: { label: string; url: string };
  /** Why this person gets it. */
  reason: string;
  role?: Role;
  values?: Values;
}

const MAX_VALUE_LENGTH = 1000;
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

// The brand is always known.
function format(template: string, values: Values): string {
  const plain: Record<string, string> = { brand: appConfig.displayName };
  for (const [name, value] of Object.entries(values)) plain[name] = clean(value);
  return formatText(template, plain);
}

/** One of our texts with its data, as plain text. */
export const fill = (template: string, values: Values = {}): string =>
  capitalize(format(template, values));

/** A short code is read and copied whole, so it does not break at its hyphen. */
const CODE = new RegExp(`\\b${appConfig.codePrefix}-[0-9A-Z]{5,8}\\b`, 'g');
const unbroken = (html: string) => html.replace(CODE, '<span style="white-space:nowrap">$&</span>');

// The emphasis is ours, so it is read before the data goes in.
const EMPHASIS = /\*\*(.+?)\*\*/;

const FONT = `-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif`;
const INK = '#430a1d';
const SOFT = '#6a3a48';
const BIG = `font-family:${FONT};font-size:18px;line-height:28px;color:${INK}`;
const SMALL = `font-family:${FONT};font-size:16px;line-height:25px;color:${SOFT}`;
const FINE = `margin:0 0 12px;font-family:${FONT};font-size:15px;line-height:23px;color:${SOFT}`;
const TABLE = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';

const TAG_COLOURS: Record<Tone, [string, string]> = {
  seen: ['#ffc247', '#3a2500'],
  found: ['#1b5e9e', '#ffffff'],
  urgent: ['#b4213f', '#ffffff'],
  home: ['#0e6147', '#ffffff'],
};
/** Behind each drawing, by day and by night. */
const BANNER_COLOURS: Record<Banner, [string, string]> = {
  home: ['#cfeadd', '#1d4b3b'],
  thanks: ['#ffe3db', '#5e362c'],
  adopted: ['#ffe3db', '#5e362c'],
};

// Gmail reads the second copy, under its own attribute; the rest, the media query.
const dark = (scope: string) =>
  [
    '.fondo{background:#1c1819!important}',
    '.carta{background:#2c2424!important;border-color:#54423f!important}',
    '.t1{color:#ffd8ca!important}',
    '.t2{color:#f6ece7!important}',
    '.t3{color:#d6c4bc!important}',
    '.cajita{background:#3a2f2e!important}',
    '.linea{border-color:#54423f!important}',
    '.dinero{background:#5b2434!important}',
    '.sec{background:#2c2424!important;border-color:#b49b92!important}',
    '.sec a{color:#ffd8ca!important}',
    ...Object.entries(BANNER_COLOURS).map(
      ([name, [, night]]) => `.b-${name}{background:${night}!important}`,
    ),
  ]
    .map((rule) => scope + rule)
    .join('');

const STYLE = [
  ':root{color-scheme:light dark;supported-color-schemes:light dark}',
  'body{margin:0;padding:0;-webkit-text-size-adjust:100%;text-size-adjust:100%}',
  '@media (max-width:620px){.caja{width:100%!important}.lado{padding-left:20px!important;padding-right:20px!important}.boton{width:100%!important}.tit{font-size:27px!important;line-height:33px!important}.cod{font-size:38px!important}.aire{padding-left:10px!important;padding-right:10px!important}}',
  `@media (prefers-color-scheme:dark){${dark('')}}`,
  dark('[data-ogsc] '),
].join('\n');

/** A picture with its version for the dark. */
const picture = (site: string, name: string, image: string) =>
  `<picture><source srcset="${escapeHtml(`${site}/email/${name}-dark.png`)}" media="(prefers-color-scheme:dark)">${image}</picture>`;

const row = (html: string, padding = '0 32px 20px') =>
  `<tr><td class="lado" style="padding:${padding}">${html}</td></tr>`;

/** An address that opens a new message keeps only who it is written to. */
const shown = (url: string) =>
  url.startsWith('mailto:') ? decodeURIComponent(url.slice(7).split('?')[0]!) : url;

/**
 * The email in both versions. `site` is where the web is served, which also
 * serves the few pictures: every message reads well without them.
 */
export function renderEmail(parts: EmailParts, site: string): EmailContent {
  const { tag, banner, code, photos = [], button, warning, link, role, values = {} } = parts;
  const brand = appConfig.displayName;
  const say = (template: string) => fill(template, values);
  const plain = (template: string) => say(template.replaceAll('**', ''));
  const rich = (template: string) =>
    template
      .split(EMPHASIS)
      .map((piece, at) => {
        if (!piece) return '';
        // Only the first letter of the whole sentence is raised.
        const html = unbroken(escapeHtml(at === 0 ? say(piece) : format(piece, values)));
        return at % 2 ? `<strong>${html}</strong>` : html;
      })
      .join('');

  const subject = say(parts.subject);
  const heading = say(parts.heading);
  const paragraphs = parts.paragraphs;
  // A value is shown as it was given: an address must not start with a capital.
  const facts = (parts.facts ?? []).map(
    ([label, value]) => [say(label), format(value, values)] as const,
  );
  const notes = parts.notes ?? [];
  const reason = say(parts.reason);
  const tagline = say(FRAME_TEXTS.tagline);

  const image = ({ url, alt, width = 534 }: EmailPhoto, max = width) =>
    `<img src="${escapeHtml(url)}" width="${max}" alt="${escapeHtml(say(alt))}" class="ancha cajita t2" style="display:block;width:100%;max-width:${max}px;height:auto;margin:0 auto;border:0;border-radius:12px;background:#ffede7;font-family:${FONT};font-size:16px;line-height:24px;color:${INK}">`;

  const buttonRow = () => {
    const { label, url, secondary } = button!;
    const background = secondary ? '#ffffff' : '#ff937f';
    const border = secondary ? 'border:2px solid #8d6470;' : '';
    return row(
      `<table ${TABLE} class="boton"><tr><td align="center" bgcolor="${background}"${secondary ? ' class="sec"' : ''} style="background:${background};border-radius:12px;${border}mso-padding-alt:16px 28px"><a href="${escapeHtml(url)}" target="_blank" style="display:block;padding:16px 28px;font-family:${FONT};font-size:19px;line-height:24px;font-weight:700;color:${INK};text-decoration:none">${escapeHtml(say(label))}</a></td></tr></table>`,
    );
  };

  const rows: string[] = [];
  if (banner) {
    const [day] = BANNER_COLOURS[banner];
    const drawing = `<img src="${escapeHtml(`${site}/email/banner-${banner}.png`)}" width="598" alt="" class="ancha" style="display:block;width:100%;max-width:598px;height:auto;border:0;border-radius:15px 15px 0 0">`;
    rows.push(
      `<tr><td class="b-${banner}" bgcolor="${day}" style="background:${day};border-radius:15px 15px 0 0;font-size:0;line-height:0">${picture(site, `banner-${banner}`, drawing)}</td></tr>`,
    );
  }

  let top = '';
  if (tag) {
    const [background, colour] = TAG_COLOURS[tag.tone];
    top += `<table ${TABLE} style="margin:0 0 14px"><tr><td bgcolor="${background}" style="background:${background};border-radius:6px;padding:5px 11px;font-family:${FONT};font-size:16px;line-height:22px;font-weight:700;color:${colour}">${escapeHtml(say(tag.label))}</td></tr></table>`;
  }
  top += `<h1 class="t1 tit" style="margin:0 0 12px;font-family:${FONT};font-size:29px;line-height:36px;font-weight:800;letter-spacing:-.3px;color:${INK}">${escapeHtml(heading)}</h1>`;
  top += paragraphs
    .map(
      (text, at) =>
        `<p class="t2" style="margin:0 0 14px;${BIG}${at === paragraphs.length - 1 ? ';margin-bottom:0' : ''}">${rich(text)}</p>`,
    )
    .join('');
  rows.push(row(top, '30px 32px 20px'));

  if (code) {
    const spacing = /^\d+$/.test(code) ? 6 : 2;
    rows.push(
      row(
        `<table ${TABLE} width="100%"><tr><td align="center" class="cajita" bgcolor="#ffede7" style="background:#ffede7;border-radius:12px;padding:20px 10px"><span class="t1 cod" style="font-family:${FONT};font-size:42px;line-height:50px;font-weight:800;letter-spacing:${spacing}px;color:${INK};white-space:nowrap">${escapeHtml(code)}</span></td></tr></table>`,
      ),
    );
  }
  const single = photos.length === 1;
  if (single) rows.push(row(image(photos[0]!)));
  else if (photos.length > 1) {
    const lines: string[] = [];
    for (let at = 0; at < photos.length; at += 2) {
      const cells = [0, 1].map((side) => {
        const photo = photos[at + side];
        const gap = side ? 'left' : 'right';
        return `<td width="50%" valign="top" style="padding-${gap}:6px;padding-bottom:${at + 2 < photos.length ? 12 : 0}px">${photo ? image(photo, 261) : ''}</td>`;
      });
      lines.push(`<tr>${cells.join('')}</tr>`);
    }
    rows.push(row(`<table ${TABLE} width="100%">${lines.join('')}</table>`));
  }
  // Right under the photo, so that a small phone shows it without scrolling.
  if (button && single) rows.push(buttonRow());
  if (facts.length > 0) {
    const lines = facts.map(
      ([label, value], at) =>
        `<tr><td class="linea" style="padding:12px 18px;${at ? 'border-top:1px solid #ecd9d3' : ''}"><span class="t3" style="display:block;font-family:${FONT};font-size:15px;line-height:21px;color:${SOFT}">${escapeHtml(label)}</span><span class="t2" style="display:block;font-family:${FONT};font-size:18px;line-height:26px;font-weight:700;color:${INK};word-break:break-word">${escapeHtml(value)}</span></td></tr>`,
    );
    rows.push(
      row(
        `<table ${TABLE} width="100%" class="cajita" bgcolor="#fff6f3" style="background:#fff6f3;border-radius:12px">${lines.join('')}</table>`,
      ),
    );
  }
  if (warning) {
    rows.push(
      row(
        `<table ${TABLE} width="100%"><tr><td class="dinero" bgcolor="#fce4e8" style="background:#fce4e8;border-radius:12px;padding:16px 18px"><p class="t2" style="margin:0;${BIG};font-weight:700">${escapeHtml(warning)}</p></td></tr></table>`,
      ),
    );
  }
  if (button && !single) rows.push(buttonRow());
  if (notes.length > 0) {
    rows.push(
      row(
        notes
          .map((note, at) => {
            const last = at === notes.length - 1 ? ';margin-bottom:0' : '';
            if (typeof note !== 'string') {
              const url = escapeHtml(note.url);
              return `<p style="margin:0 0 14px;${SMALL};word-break:break-all${last}"><a href="${url}" class="t2" style="color:${INK};font-weight:700">${url}</a></p>`;
            }
            return `<p class="t3" style="margin:0 0 14px;${SMALL}${last}">${rich(note)}</p>`;
          })
          .join(''),
      ),
    );
  }
  if (link) {
    rows.push(
      row(
        `<p class="t2" style="margin:0 0 6px;${BIG}"><a href="${escapeHtml(link.url)}" target="_blank" class="t2" style="color:${INK};font-weight:700;text-decoration:underline">${escapeHtml(say(link.label))}</a></p>`,
      ),
    );
  }
  rows.push('<tr><td style="height:10px;font-size:0;line-height:10px">&nbsp;</td></tr>');

  const copy =
    button && !button.url.startsWith('mailto:')
      ? `<p class="t3" style="${FINE}">${escapeHtml(FRAME_TEXTS.copy)}<br><a href="${escapeHtml(button.url)}" class="t3" style="color:${SOFT};word-break:break-all">${escapeHtml(button.url)}</a></p>`
      : '';
  const logo = `<img src="${escapeHtml(`${site}/email/logo.png`)}" width="112" height="47" alt="${escapeHtml(brand)}" class="t1" style="display:block;border:0;font-family:${FONT};font-size:28px;line-height:44px;font-weight:800;color:${INK}">`;
  const footerLink = (path: string, label: string) =>
    `<a href="${escapeHtml(`${site}${path}`)}" class="t3" style="color:${SOFT}">${escapeHtml(label)}</a>`;
  // Keeps the mailbox from filling the preview with what comes next.
  const filler = '&#847;&zwnj;&nbsp;'.repeat(60);

  const html = `<!doctype html>
<html lang="es" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no,date=no,address=no,email=no,url=no">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(subject)}</title>
<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><style>td,p,a,h1,span{font-family:Arial,sans-serif!important}</style><![endif]-->
<style>
${STYLE}
</style>
</head>
<body class="fondo" style="margin:0;padding:0;background:#fff6f3">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#fff6f3;opacity:0">${escapeHtml(say(parts.preview))}${filler}</div>
<table ${TABLE} width="100%" class="fondo" bgcolor="#fff6f3" style="background:#fff6f3">
<tr><td align="center" class="aire" style="padding:22px 12px 34px">
<!--[if mso]><table ${TABLE} width="600"><tr><td><![endif]-->
<table ${TABLE} class="caja" width="600" style="width:100%;max-width:600px">
<tr><td style="padding:0 6px 16px">
<table ${TABLE} width="100%"><tr>
<td valign="middle">${picture(site, 'logo', logo)}</td>
<td valign="middle" align="right" class="t3" style="font-family:${FONT};font-size:16px;line-height:22px;color:${SOFT}">${role ? escapeHtml(FRAME_TEXTS.roles[role]) : ''}</td>
</tr></table>
</td></tr>
<tr><td class="carta" bgcolor="#ffffff" style="background:#ffffff;border:1px solid #ecd9d3;border-radius:16px">
<table ${TABLE} width="100%">
${rows.join('\n')}
</table>
</td></tr>
<tr><td class="lado" style="padding:22px 32px 0">
${copy}<p class="t3" style="${FINE}">${escapeHtml(reason)}</p>
<p class="t3" style="${FINE};margin-bottom:0">${escapeHtml(tagline)}<br>${footerLink('/es/help', FRAME_TEXTS.help)} &nbsp; ${footerLink('/es/privacy', FRAME_TEXTS.privacy)}</p>
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>
`;

  const labelled = (label: string, url: string) => `${say(label)}:\n${shown(url)}`;
  const text = [
    heading,
    ...paragraphs.map(plain),
    code,
    facts.map(([label, value]) => `${label}: ${value}`).join('\n'),
    warning,
    button && labelled(button.label, button.url),
    ...notes.map((note) => (typeof note === 'string' ? plain(note) : note.url)),
    link && labelled(link.label, link.url),
    `--\n${reason}\n${tagline}\n${FRAME_TEXTS.help}: ${site}/es/help`,
  ];

  return { subject, html, text: `${text.filter(Boolean).join('\n\n')}\n` };
}
