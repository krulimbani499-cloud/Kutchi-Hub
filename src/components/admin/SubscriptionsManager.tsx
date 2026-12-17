import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  adminListPlans,
  adminListBusinessesForSubs,
  adminListSubscriptions,
  assignPlanToBusiness,
  getActiveSubscriptionsForBusiness,
  updateBusinessSubscription,
  cancelBusinessSubscription,
} from "@/lib/plans.functions";
import { addMonths, currentSubscriptions, periodLabel, planPeriodMonths, planYearlyPrice, toLocalInputValue } from "@/lib/subscription-utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ListSearchInput } from "@/components/ListSearchInput";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { matchesSearch } from "@/lib/list-search";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Plus, X, Ban, Pencil } from "lucide-react";
import { toast } from "sonner";

export type SubscriptionFormInitial = {
  id?: string | null;
  businessId?: string;
  planId?: string;
  billingCycle?: "monthly" | "yearly";
  expiresAt?: string;
  amountPaid?: string;
  paymentRef?: string;
  notes?: string;
};

/** `yearlyPrice` is the plan price for one billing period; `months` is how long that period is (36 for a 3-year plan). */
export type SubscriptionPlanOption = { id: string; name: string; yearlyPrice: number; months?: number };

/**
 * The assign / edit / renew form. Used by the Subscriptions tab and by the Overview
 * ("Assign plan" and "Renew"), so there is exactly one copy of the save logic.
 * New assignments default to the plan's own period (a 3-year plan expires 3 years from now; every plan
 * is 12 months until billing_period_months exists) and to the plan price as the amount paid. Both can be
 * changed. The amount paid is required for new assignments and renewals; editing keeps everything optional.
 */
export function SubscriptionForm({
  plans,
  businesses = [],
  businessSearch = "",
  onBusinessSearchChange,
  businessesLoading = false,
  initial = {},
  lockedBusinessName,
  onDone,
  onCancel,
}: {
  plans: SubscriptionPlanOption[];
  businesses?: { id: string; name: string; city: string | null }[];
  /** Search text for the business picker; the parent runs the (server-side) search and passes the results in `businesses`. */
  businessSearch?: string;
  onBusinessSearchChange?: (value: string) => void;
  businessesLoading?: boolean;
  initial?: SubscriptionFormInitial;
  lockedBusinessName?: string;
  onDone: () => void | Promise<void>;
  onCancel: () => void;
}) {
  const assignFn = useServerFn(assignPlanToBusiness);
  const activeFn = useServerFn(getActiveSubscriptionsForBusiness);
  const inFlight = useRef(false);
  const [confirmMessage, setConfirmMessage] = useState<string | null>(null);
  const updateFn = useServerFn(updateBusinessSubscription);
  const isEdit = !!initial.id;
  const [saving, setSaving] = useState(false);
  const initialPlan = plans.find((p) => p.id === initial.planId);
  const [form, setForm] = useState(() => ({
    id: initial.id ?? null,
    businessId: initial.businessId ?? "",
    // Kept in form state so the selected business stays visible even when a new search no longer lists it.
    businessName: "",
    planId: initial.planId ?? "",
    billingCycle: initial.billingCycle ?? ("yearly" as "monthly" | "yearly"),
    expiresAt: initial.expiresAt ?? (initial.id ? "" : toLocalInputValue(addMonths(new Date(), initialPlan?.months ?? 12))),
    amountPaid: initial.amountPaid ?? (!initial.id && initialPlan ? String(initialPlan.yearlyPrice) : ""),
    paymentRef: initial.paymentRef ?? "",
    notes: initial.notes ?? "",
  }));
  // Once the admin types a date / amount themselves, picking another plan no longer overwrites it.
  const [expiresTouched, setExpiresTouched] = useState(!!initial.expiresAt || isEdit);
  const [amountTouched, setAmountTouched] = useState(!!initial.amountPaid || isEdit);

  const changePlan = (planId: string) => {
    const plan = plans.find((p) => p.id === planId);
    setForm((f) => ({
      ...f,
      planId,
      // New assignments only: the plan's own duration and price become the defaults.
      expiresAt: !isEdit && plan && !expiresTouched ? toLocalInputValue(addMonths(new Date(), plan.months ?? 12)) : f.expiresAt,
      amountPaid: !isEdit && plan && !amountTouched ? String(plan.yearlyPrice) : f.amountPaid,
    }));
  };

  const selectedPlan = plans.find((p) => p.id === form.planId);

  const save = async () => {
    if (form.id) {
      if (!form.planId) { toast.error("Pick a plan"); return; }
      setSaving(true);
      try {
        await updateFn({ data: {
          id: form.id, planId: form.planId, billingCycle: form.billingCycle,
          expiresAt: form.expiresAt || null,
          amountPaid: form.amountPaid ? Number(form.amountPaid) : null,
          paymentRef: form.paymentRef || null, notes: form.notes || null,
        }});
        toast.success("Subscription updated");
        await onDone();
      } catch (e: any) { toast.error(e?.message || "Failed"); }
      finally { setSaving(false); }
      return;
    }
    if (!form.businessId || !form.planId) { toast.error("Pick a business and plan"); return; }
    const amount = form.amountPaid.trim() === "" ? NaN : Number(form.amountPaid);
    if (Number.isNaN(amount) || amount < 0) { toast.error("Enter the amount paid"); return; }
    // A ref, not state: a second click in the same moment sees it at once (state would still say "not saving").
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    try {
      // Already on an active plan? Ask before adding a second one (the usual cause of double entries).
      let active: Awaited<ReturnType<typeof getActiveSubscriptionsForBusiness>> = [];
      try {
        active = await activeFn({ data: { businessId: form.businessId } });
      } catch {
        // could not check: do not block the assignment
      }
      if (active.length > 0) {
        setConfirmMessage(
          `This business already has an active ${active[0].planName} plan${active[0].expiresAt ? ` until ${new Date(active[0].expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}` : " (no end date)"}. Add another?`,
        );
        return;
      }
      await assign(amount);
    } catch (e: any) { toast.error(e?.message || "Failed"); }
    finally { inFlight.current = false; setSaving(false); }
  };

  const assign = async (amount: number) => {
    await assignFn({ data: {
      businessId: form.businessId, planId: form.planId, billingCycle: form.billingCycle,
      expiresAt: form.expiresAt || null,
      amountPaid: amount,
      paymentRef: form.paymentRef || null, notes: form.notes || null,
      status: "active",
    }});
    toast.success("Plan assigned");
    await onDone();
  };

  const confirmAddAnother = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setConfirmMessage(null);
    try { await assign(Number(form.amountPaid)); }
    catch (e: any) { toast.error(e?.message || "Failed"); }
    finally { inFlight.current = false; setSaving(false); }
  };

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        {isEdit || lockedBusinessName ? (
          <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">
            {isEdit ? "Editing subscription for" : "Business:"}{" "}
            <span className="font-medium text-foreground">{lockedBusinessName || "—"}</span>
          </div>
        ) : (
          <div>
            <Label>Search business</Label>
            <Input placeholder="Type business name or city..." value={businessSearch} onChange={(e) => onBusinessSearchChange?.(e.target.value)} />
            {form.businessId && form.businessName && (
              <p className="mt-2 text-xs text-muted-foreground">Selected: <span className="font-medium text-foreground">{form.businessName}</span></p>
            )}
            <div className="mt-2 max-h-40 overflow-y-auto rounded-md border border-border">
              {businessesLoading && <p className="px-3 py-2 text-sm text-muted-foreground">Searching…</p>}
              {!businessesLoading && businesses.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">No business found</p>}
              {!businessesLoading && businesses.map((b) => (
                <button key={b.id} type="button"
                  onClick={() => setForm((f) => ({ ...f, businessId: b.id, businessName: b.name }))}
                  className={`block w-full px-3 py-2 text-left text-sm hover:bg-muted ${form.businessId === b.id ? "bg-muted font-medium" : ""}`}>
                  {b.name} {b.city && <span className="text-xs text-muted-foreground">— {b.city}</span>}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label>Plan *</Label>
            <select className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" value={form.planId} onChange={(e) => changePlan(e.target.value)}>
              <option value="">Select plan</option>
              {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <Label>Billing cycle</Label>
            <select className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" value={form.billingCycle} onChange={(e) => setForm((f) => ({ ...f, billingCycle: e.target.value as "monthly" | "yearly" }))}>
              <option value="yearly">Yearly</option>
              <option value="monthly">Monthly</option>
            </select>
          </div>
          <div><Label>Expires at</Label><Input type="datetime-local" value={form.expiresAt} onChange={(e) => { setExpiresTouched(true); setForm((f) => ({ ...f, expiresAt: e.target.value })); }} /></div>
          <div>
            <Label>Amount paid (₹){isEdit ? "" : " *"}</Label>
            <Input type="number" min={0} required={!isEdit} value={form.amountPaid} onChange={(e) => { setAmountTouched(true); setForm((f) => ({ ...f, amountPaid: e.target.value })); }} />
            {selectedPlan && (
              <p className="mt-1 text-xs text-muted-foreground">
                Plan price: ₹{selectedPlan.yearlyPrice.toLocaleString("en-IN")} / {periodLabel(selectedPlan.months ?? 12)}{" "}
                <button type="button" className="font-medium text-primary hover:underline"
                  onClick={() => { setAmountTouched(true); setForm((f) => ({ ...f, amountPaid: String(selectedPlan.yearlyPrice) })); }}>
                  Use plan price
                </button>
              </p>
            )}
          </div>
          <div className="sm:col-span-2"><Label>Payment reference</Label><Input placeholder="Optional (UPI ref, invoice no, etc.)" value={form.paymentRef} onChange={(e) => setForm((f) => ({ ...f, paymentRef: e.target.value }))} /></div>
          <div className="sm:col-span-2"><Label>Notes</Label><Textarea rows={2} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} /></div>
        </div>
        <div className="flex gap-2">
          <Button onClick={save} disabled={saving}>
            {saving ? "Saving..." : isEdit ? "Save changes" : "Assign"}
          </Button>
          <Button variant="outline" onClick={onCancel}><X className="mr-1 h-4 w-4" /> Cancel</Button>
        </div>
        <Dialog open={confirmMessage !== null} onOpenChange={(open) => { if (!open) setConfirmMessage(null); }}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Plan already active</DialogTitle>
              <DialogDescription>{confirmMessage}</DialogDescription>
            </DialogHeader>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirmMessage(null)}>Cancel</Button>
              <Button onClick={() => void confirmAddAnother()} disabled={saving}>Add another</Button>
            </div>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}

export function SubscriptionsManager({
  planFilter,
  onClearFilter,
}: {
  /** Set when arriving from an Overview plan card: show only businesses currently on this plan. */
  planFilter?: { planId: string; planName: string } | null;
  onClearFilter?: () => void;
}) {
  const queryClient = useQueryClient();
  const { data: plans = [] } = useQuery({ queryKey: ["admin", "plans"], queryFn: () => adminListPlans() });
  const { data: subs = [], refetch } = useQuery({ queryKey: ["admin", "subscriptions"], queryFn: () => adminListSubscriptions() });
  const cancelFn = useServerFn(cancelBusinessSubscription);

  const [formState, setFormState] = useState<{ initial: SubscriptionFormInitial; businessName?: string } | null>(null);
  const [businessText, setBusinessText] = useState("");
  const businessSearch = useDebouncedValue(businessText.trim(), 300);
  // Server-side search: the picker no longer depends on a capped, alphabetical list of all businesses.
  const { data: businesses = [], isFetching: businessesFetching } = useQuery({
    queryKey: ["admin", "subs-businesses", businessSearch],
    queryFn: () => adminListBusinessesForSubs({ data: { search: businessSearch } }),
    enabled: !!formState && !formState.initial.id && !formState.businessName,
  });
  const [listText, setListText] = useState("");
  const listSearch = useDebouncedValue(listText, 150);

  const planOptions: SubscriptionPlanOption[] = plans.map((p) => ({ id: p.id, name: p.name, yearlyPrice: planYearlyPrice(p), months: planPeriodMonths(p) }));

  const refreshAll = async () => {
    setFormState(null);
    setBusinessText("");
    await queryClient.invalidateQueries({ queryKey: ["admin"] });
  };

  const startEdit = (s: (typeof subs)[number]) => {
    setFormState({
      businessName: s.business?.name ?? "",
      initial: {
        id: s.id,
        businessId: s.business_id,
        planId: s.plan_id,
        billingCycle: (s.billing_cycle as "monthly" | "yearly") ?? "monthly",
        // local time, so saving without touching the field does not shift the expiry
        expiresAt: s.expires_at ? toLocalInputValue(new Date(s.expires_at)) : "",
        amountPaid: s.amount_paid != null ? String(s.amount_paid) : "",
        paymentRef: s.payment_ref ?? "",
        notes: s.notes ?? "",
      },
    });
  };

  const cancelSub = async (id: string) => {
    if (!confirm("Cancel this subscription?")) return;
    try { await cancelFn({ data: { id } }); toast.success("Cancelled"); await refreshAll(); }
    catch (e: any) { toast.error(e?.message || "Failed"); }
  };

  const byPlan = planFilter
    ? currentSubscriptions(subs).filter((s) => s.plan_id === planFilter.planId)
    : subs;
  const visibleSubs = byPlan.filter((s) =>
    matchesSearch(listSearch, {
      text: [s.business?.name, s.business?.city, s.business?.slug, s.plan?.name, s.status],
      phones: [s.business?.phone, s.business?.phone_secondary],
    }),
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-foreground">Business Subscriptions</h2>
          <p className="text-sm text-muted-foreground">Manually assign paid plans to businesses.</p>
        </div>
        {!formState && <Button onClick={() => setFormState({ initial: {} })}><Plus className="mr-1 h-4 w-4" /> Assign plan</Button>}
      </div>

      {planFilter && (
        <div className="flex items-center gap-2 text-sm">
          <Badge variant="secondary">Showing active {planFilter.planName} subscriptions</Badge>
          <button type="button" onClick={onClearFilter} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
            <X className="h-3.5 w-3.5" /> Clear filter
          </button>
        </div>
      )}

      {formState && (
        <SubscriptionForm
          key={formState.initial.id ?? "new"}
          plans={planOptions}
          businesses={businesses}
          businessSearch={businessText}
          onBusinessSearchChange={setBusinessText}
          businessesLoading={businessesFetching || businessText.trim() !== businessSearch}
          initial={formState.initial}
          lockedBusinessName={formState.businessName}
          onDone={refreshAll}
          onCancel={() => { setFormState(null); setBusinessText(""); }}
        />
      )}

      {byPlan.length > 0 && (
        <div className="space-y-2">
          <ListSearchInput value={listText} onChange={setListText} className="sm:max-w-sm" />
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {visibleSubs.length} of {byPlan.length} subscriptions
          </p>
        </div>
      )}

      <div className="grid gap-3">
        {byPlan.length > 0 && visibleSubs.length === 0 && (
          <Card>
            <CardContent className="p-6 text-center">
              <p className="font-medium text-foreground">Koi business nahi mila</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => setListText("")}>Clear</Button>
            </CardContent>
          </Card>
        )}
        {byPlan.length === 0 && <Card><CardContent className="p-6 text-center text-muted-foreground">{planFilter ? "No active subscriptions on this plan." : "No subscriptions yet."}</CardContent></Card>}
        {visibleSubs.map((s) => (
          <Card key={s.id}>
            <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold text-foreground">{s.business?.name ?? "—"}</h3>
                  <Badge className="bg-[#ff6a00] text-white">{s.plan?.name ?? "—"}</Badge>
                  <Badge variant="outline">{s.billing_cycle}</Badge>
                  <Badge variant={s.status === "active" ? "default" : "secondary"}>{s.status}</Badge>
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  Started {new Date(s.started_at).toLocaleDateString()}
                  {s.expires_at && ` · Expires ${new Date(s.expires_at).toLocaleDateString()}`}
                  {s.amount_paid != null && ` · ₹${Number(s.amount_paid).toLocaleString("en-IN")}`}
                </div>
                {s.notes && <div className="mt-1 text-xs text-muted-foreground">Note: {s.notes}</div>}
              </div>
              <div className="flex shrink-0 gap-2">
                <Button size="sm" variant="outline" onClick={() => startEdit(s)}><Pencil className="mr-1 h-3.5 w-3.5" /> Edit</Button>
                {s.status === "active" && (
                  <Button size="sm" variant="outline" onClick={() => cancelSub(s.id)}><Ban className="mr-1 h-3.5 w-3.5" /> Cancel</Button>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
