// Category addresses that changed in the category clean-up (supabase/pending/category-cleanup): spelling fixes and duplicates that were merged
// into one category. A link that was shared with the old address is sent on (301) to the new one.
// Used only when the old address finds nothing, so it is harmless before the SQL has been run: until then the old page still exists
// and is shown as it is.
const RENAMED: Record<string, string> = {
  pacaging: "packaging",
  "air-recever": "air-receiver",
  "fashion-accesiores": "fashion-accessories",
  petrolpump: "petrol-pump",
  electrician: "electricians",
  "pharma-company": "pharmaceutical-company",
  "mutual-fund-investment": "mutual-funds",
  "saw-mill-wooden": "saw-mill",
  "steel-fabrication": "steel-fabrication-and-ms-fabrication",
};

export const renamedCategory = (slug: string): string | null => {
  const key = slug.trim().toLowerCase();
  return Object.hasOwn(RENAMED, key) ? RENAMED[key] : null;
};
