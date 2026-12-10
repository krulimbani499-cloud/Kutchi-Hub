// Listings whose address was made from the contact person's name and has been renamed to the business name
// (supabase/pending/fix-name-slugs). A link that was shared with the old address is sent on to the new one.
// Used only when the old address finds nothing, so it is harmless before the SQL has been run.
const RENAMED: Record<string, string> = {
  "aryan-patel": "shree-krishna-ro-sales-and-service",
  "meet-patel-kano": "shree-dipeswari-electric-work",
  "dipu-rudani": "raj-uma-enterprise",
  "dhaval-bhojani": "d-vision-dhaval-bhojani",
};

export const renamedSlug = (slug: string): string | null => {
  const key = slug.trim().toLowerCase();
  return Object.hasOwn(RENAMED, key) ? RENAMED[key] : null;
};
