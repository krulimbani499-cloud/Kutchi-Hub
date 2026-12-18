import { PackageCard } from "@/components/travel/PackageCard";
import type { TravelPackage } from "@/lib/travel-packages";

/** "Holiday Packages" above the enquiry form of /travel. Nothing at all (no heading, no space) when no package is published. */
export function PackagesSection({ packages }: { packages: TravelPackage[] }) {
  if (packages.length === 0) return null;
  return (
    <section aria-labelledby="travel-packages" data-packages-section className="mb-6 rounded-2xl border border-border bg-background p-4 shadow-lg sm:p-6">
      <h2 id="travel-packages" className="text-lg font-extrabold text-foreground">
            Holiday Packages <span className="text-sm font-normal text-muted-foreground">/ હોલિડે પેકેજ</span>
      </h2>
      <p className="mt-0.5 text-sm text-muted-foreground">Pick a package and tap “Enquire now”. Our team calls you back.</p>
      <ul className="-mx-1 mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2 sm:grid sm:grid-cols-2 sm:overflow-visible sm:pb-0">
        {packages.map((p) => (
          <li key={p.id} className="w-[78%] shrink-0 snap-start sm:w-auto">
            <PackageCard p={p} />
          </li>
        ))}
      </ul>
    </section>
  );
}
