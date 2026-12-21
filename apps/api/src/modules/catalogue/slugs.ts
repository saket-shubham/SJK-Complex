const MAX_LENGTH = 80;

/**
 * The part of a page address made from a name: "Hex bolt M8 × 40 mm, zinc" becomes
 * `hex-bolt-m8-40-mm-zinc`. Accents are dropped, everything that is not a letter or digit
 * becomes one hyphen, and a long name is cut at a hyphen. Returns `''` for a name with no
 * letter or digit in it.
 */
export function slugify(text: string): string {
  const slug = text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (slug.length <= MAX_LENGTH) return slug;
  const cut = slug.slice(0, MAX_LENGTH + 1);
  const end = cut.lastIndexOf('-');
  return (end > 0 ? cut.slice(0, end) : cut.slice(0, MAX_LENGTH)).replace(/-+$/, '');
}

/**
 * The first of `base`, `base-2`, `base-3`... that is not in `taken`. The numbered form is
 * shortened where needed so that it still fits.
 */
export function firstFreeSlug(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let number = 2; ; number += 1) {
    const suffix = `-${number}`;
    const candidate = `${base.slice(0, MAX_LENGTH - suffix.length).replace(/-+$/, '')}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}
