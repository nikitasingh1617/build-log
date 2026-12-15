// Only plain web links may be rendered as hrefs; this blocks javascript: and data: URLs.
export const safeUrl = (value?: string | null) => (/^https?:\/\//i.test(value?.trim() || "") ? value!.trim() : undefined);
