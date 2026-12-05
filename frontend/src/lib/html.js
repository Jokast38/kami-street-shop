// Content synced from WordPress/WooCommerce sometimes ships <img> tags without an
// alt attribute. Search engines flag this as a missing-alt accessibility/SEO issue,
// so patch in a fallback alt (derived from the surrounding page title) before the
// HTML is injected via dangerouslySetInnerHTML.
export function withImageAlt(html, fallbackAlt) {
  if (!html) return "";
  const safeFallback = (fallbackAlt || "Kami Street").replace(/"/g, "&quot;");
  return html.replace(/<img((?:(?!alt=)[^>])*)>/gi, (match, attrs) => `<img${attrs} alt="${safeFallback}">`);
}

// Content pasted from an AI assistant or a Markdown source sometimes keeps
// Markdown link syntax ([texte](url)) instead of a real <a> tag, so it renders
// as inert text once injected via dangerouslySetInnerHTML. Convert any that
// slipped through before display, while leaving already-real <a> tags alone.
export function markdownLinksToHtml(html) {
  if (!html) return "";
  return html.replace(/\[([^\[\]]+)\]\((https?:\/\/[^\s()]+|\/[^\s()]*)\)/g, (match, text, url) => {
    const safeUrl = url.replace(/"/g, "&quot;");
    const external = /^https?:\/\//i.test(url);
    return `<a href="${safeUrl}"${external ? ' target="_blank" rel="noopener"' : ""}>${text}</a>`;
  });
}
