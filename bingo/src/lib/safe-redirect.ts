/** N'autorise que les redirections internes (« /espace », jamais « //site.tld » ni une URL absolue). */
export function safeNext(value: string | null | undefined, fallback = '/espace'): string {
  if (!value || typeof value !== 'string') return fallback;
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return fallback;
  return value;
}
