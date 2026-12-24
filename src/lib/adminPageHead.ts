export function adminDocumentTitle(section: string): string {
  return `${section} | New European Strategies`;
}

/** Metadata for private administration screens. */
export function adminPageHead(section: string, description: string) {
  const title = adminDocumentTitle(section);
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  };
}
