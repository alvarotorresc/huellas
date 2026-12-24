// Shown by the app instead of the web when the WebView of the phone is too old
// for it. It cannot use the web: it is what does not work there.

const escape = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export function outdatedPage(title: string, body: string): string {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escape(title)}</title>
<style>
body { margin: 0; padding: 48px 24px; background: #fff6f3; color: #430a1d; font: 18px/1.5 sans-serif; }
@media (prefers-color-scheme: dark) { body { background: #22050f; color: #ffe4dc; } }
</style>
</head>
<body>
<h1>${escape(title)}</h1>
<p>${escape(body)}</p>
</body>
</html>
`;
}
