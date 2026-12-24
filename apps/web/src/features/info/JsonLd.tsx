/** What a page is, said to search engines in the words of schema.org. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  // Only texts of ours get here, and none of them can close the element.
  const json = JSON.stringify({ '@context': 'https://schema.org', ...data }).replaceAll(
    '<',
    String.raw`\u003c`,
  );

  // eslint-disable-next-line @eslint-react/dom-no-dangerously-set-innerhtml
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
