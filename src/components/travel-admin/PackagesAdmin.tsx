import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, ImageOff, MapPin, Pencil, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { PackageForm } from "@/components/travel-admin/PackageForm";
import { todayInIndia } from "@/lib/india-date";
import { durationText, packagePath, priceText, type TravelPackage } from "@/lib/travel-packages";
import { PackageDbError, loadPackagesAsStaff, setPackagePublished } from "@/lib/travel-packages-staff";

export const PACKAGES_KEY = ["travel-packages-admin"] as const;

/** Travel Desk > Packages: the list (photo, title, destination, duration, price, Published / Draft, Edit, publish switch) and the form. */
export function PackagesAdmin() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<"new" | TravelPackage | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);
  const { data, isPending, isError, error, refetch, isFetching } = useQuery({ queryKey: PACKAGES_KEY, queryFn: loadPackagesAsStaff, staleTime: 15_000, retry: false });

  const today = todayInIndia();

  const togglePublished = async (p: TravelPackage, on: boolean) => {
    if (on && !p.coverImageUrl) {
      toast.error("Publish karne ke liye pehle cover photo daalo (Edit).");
      return;
    }
    setToggling(p.id);
    try {
      await setPackagePublished(p.id, on);
      await qc.invalidateQueries({ queryKey: PACKAGES_KEY });
      // The public pages keep a copy for a minute or two: say so, so nobody thinks it failed.
      toast.success(on ? "Published. Site par 1-2 minute mein dikhega." : "Unpublished (draft).");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update nahi hua");
    } finally {
      setToggling(null);
    }
  };

  if (editing) {
    return (
      <PackageForm
        initial={editing === "new" ? null : editing}
        onDone={() => {
          setEditing(null);
          void qc.invalidateQueries({ queryKey: PACKAGES_KEY });
        }}
      />
    );
  }

  const packages = data ?? [];

  return (
    <div className="space-y-4" data-packages-admin>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Holiday packages</h2>
          <p className="text-sm text-muted-foreground">Published packages show on kutchihub.com/travel.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => void refetch()} disabled={isFetching} aria-label="Refresh">
            <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
          </Button>
          <Button size="sm" className="bg-[#ff6a00] text-white hover:bg-[#e65f00]" onClick={() => setEditing("new")} data-add-package>
            <Plus className="mr-1 h-4 w-4" /> Add package
          </Button>
        </div>
      </div>

      {isPending ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>
      ) : isError ? (
        <Card>
          <CardContent className="space-y-3 p-6 text-center text-sm">
            <p className="font-medium text-destructive">
              {error instanceof PackageDbError && error.problem === "missing"
                ? "Packages ka table abhi set nahi hai (supabase/pending/travel-packages ki SQL run karni hai)."
                : error instanceof PackageDbError && error.problem === "denied"
                  ? "Is account ko packages ki permission nahi mili."
                  : "Packages load nahi ho paye."}
            </p>
            <p className="break-words text-muted-foreground">{error instanceof Error ? error.message : ""}</p>
            <Button size="sm" variant="outline" onClick={() => void refetch()}>Try again</Button>
          </CardContent>
        </Card>
      ) : packages.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-center text-sm text-muted-foreground">No packages yet. Tap “Add package”.</CardContent>
        </Card>
      ) : (
        <ul className="space-y-3">
          {packages.map((p) => {
            const expired = !!p.validUntil && p.validUntil < today;
            return (
              <li key={p.id}>
                <Card data-package-row data-published={p.isPublished}>
                  <CardContent className="space-y-3 p-3 sm:p-4">
                    <div className="flex gap-3">
                      {p.coverImageUrl ? (
                        <img src={p.coverImageUrl} alt="" loading="lazy" className="aspect-[4/3] w-24 shrink-0 rounded-lg object-cover sm:w-32" />
                      ) : (
                        <div className="grid aspect-[4/3] w-24 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground sm:w-32">
                          <ImageOff className="h-6 w-6" aria-hidden />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge className={p.isPublished ? "bg-emerald-100 text-emerald-900 hover:bg-emerald-100" : "bg-muted text-muted-foreground hover:bg-muted"}>
                            {p.isPublished ? "Published" : "Draft"}
                          </Badge>
                          {expired && <Badge className="bg-amber-100 text-amber-900 hover:bg-amber-100">Expired</Badge>}
                        </div>
                        <p className="mt-1 break-words text-base font-semibold leading-tight text-foreground">{p.title}</p>
                        <p className="mt-0.5 flex items-center gap-1 text-sm text-muted-foreground">
                          <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden /> {p.destination}
                        </p>
                        <p className="text-sm text-muted-foreground">{durationText(p.durationNights, p.durationDays)}</p>
                        <p className="text-sm font-medium text-foreground">{priceText(p.priceFrom)}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="outline" onClick={() => setEditing(p)} data-edit-package>
                        <Pencil className="mr-1 h-4 w-4" /> Edit
                      </Button>
                      {p.isPublished && !expired && (
                        <Button asChild size="sm" variant="ghost">
                          <a href={packagePath(p.slug)} target="_blank" rel="noopener noreferrer">
                            <ExternalLink className="mr-1 h-4 w-4" /> View
                          </a>
                        </Button>
                      )}
                      <label className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
                        Published
                        <Switch checked={p.isPublished} disabled={toggling === p.id} onCheckedChange={(on) => void togglePublished(p, on)} aria-label={`Publish ${p.title}`} />
                      </label>
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
