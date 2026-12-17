import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createServerSupabaseClient } from "./businesses.server";
import { slugify } from "./slug";
import { clearPublicCaches } from "./server-cache";
import { buildPlanOverview, type OverviewBusinessInput, type OverviewPlanInput, type OverviewSubInput } from "./subscription-utils";

export const listActivePlans = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("plans" as never)
    .select("*")
    .eq("is_active", true)
    .order("tier_order", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as PlanRow[];
});

export const adminListPlans = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("plans" as never)
      .select("*")
      .order("tier_order", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as PlanRow[];
  });

export const listAdSlots = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("ad_slots" as never)
    .select("*")
    .eq("is_active", true)
    .order("display_order", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as AdSlotRow[];
});

export const adminListAdSlots = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("ad_slots" as never)
      .select("*")
      .order("display_order", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as AdSlotRow[];
  });

const planSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(80),
  slug: z.string().transform((s) => slugify(s, 60)).pipe(z.string().min(2).max(60).regex(/^[a-z0-9-]+$/, "Lowercase letters, digits and dashes only")),
  tier_order: z.number().int().min(0).max(999).default(0),
  price_monthly: z.number().min(0).default(0),
  price_yearly: z.number().min(0).default(0),
  description: z.string().trim().max(500).optional().nullable(),
  features: z.array(z.string().trim().max(200)).max(30).default([]),
  color: z.string().trim().max(20).optional().nullable(),
  icon: z.string().trim().max(40).optional().nullable(),
  is_active: z.boolean().default(true),
  is_popular: z.boolean().default(false),
  max_photos: z.number().int().min(0).nullable().optional(),
  max_products: z.number().int().min(0).nullable().optional(),
  max_services: z.number().int().min(0).nullable().optional(),
  max_events: z.number().int().min(0).nullable().optional(),
  featured_listing: z.boolean().default(false),
  verified_badge: z.boolean().default(false),
  top_ranking: z.boolean().default(false),
  unlimited_leads: z.boolean().default(false),
  priority_support: z.boolean().default(false),
  analytics_access: z.boolean().default(false),
  banner_ad_slots: z.number().int().min(0).default(0),
  // Only sent when the column exists (after pricing-3yr/01_migration.sql); how many months the plan price covers.
  billing_period_months: z.number().int().min(1).max(120).optional(),
});

async function assertAdmin(context: { supabase: ReturnType<typeof createServerSupabaseClient>; userId: string }) {
  const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (!isAdmin) throw new Error("Forbidden");
}

export const upsertPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => planSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as never);
    const { id, ...rest } = data;
    const payload = { ...rest, features: rest.features } as never;
    if (id) {
      const { data: row, error } = await context.supabase.from("plans" as never).update(payload).eq("id", id).select("*").single();
      if (error) throw new Error(error.message);
      return row;
    }
    const { data: row, error } = await context.supabase.from("plans" as never).insert(payload).select("*").single();
    if (error) throw new Error(error.message);
    return row;
  });

export const deletePlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as never);
    const { error } = await context.supabase.from("plans" as never).delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { success: true };
  });

const adSlotSchema = z.object({
  id: z.string().uuid().optional(),
  slot_key: z.string().trim().min(2).max(60),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional().nullable(),
  price_monthly: z.number().min(0).default(0),
  price_yearly: z.number().min(0).default(0),
  max_active: z.number().int().min(1).max(100).default(1),
  is_active: z.boolean().default(true),
  display_order: z.number().int().min(0).default(0),
});

export const upsertAdSlot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => adSlotSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as never);
    const { id, ...rest } = data;
    if (id) {
      const { data: row, error } = await context.supabase.from("ad_slots" as never).update(rest as never).eq("id", id).select("*").single();
      if (error) throw new Error(error.message);
      return row;
    }
    const { data: row, error } = await context.supabase.from("ad_slots" as never).insert(rest as never).select("*").single();
    if (error) throw new Error(error.message);
    return row;
  });

export const deleteAdSlot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as never);
    const { error } = await context.supabase.from("ad_slots" as never).delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { success: true };
  });

// Subscriptions
export const adminListBusinessesForSubs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ search: z.string().trim().max(100).optional() }).parse(input ?? {}))
  .handler(async ({ data: input, context }) => {
    await assertAdmin(context as never);
    // Wildcards, commas, brackets, quotes and backslashes would break (or widen) the PostgREST .or() filter: drop them.
    const term = (input.search ?? "").replace(/[%_*,()[\]\\"']/g, " ").replace(/\s+/g, " ").trim();
    let q = context.supabase.from("businesses").select("id, name, slug, city, current_plan_id");
    q = term
      ? q.or(`name.ilike.%${term}%,city.ilike.%${term}%`).order("name", { ascending: true }).limit(30)
      : q.order("created_at", { ascending: false }).limit(30);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as BusinessLite[];
  });

export const adminListSubscriptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ businessId: z.string().uuid().optional() }).parse(input ?? {}))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as never);
    let q = context.supabase
      .from("business_subscriptions" as never)
      .select("*, plan:plans(name, slug, color), business:businesses(name, slug, city, phone, phone_secondary)")
      .order("created_at", { ascending: false });
    if (data.businessId) q = q.eq("business_id", data.businessId);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return (rows ?? []) as unknown as SubscriptionRow[];
  });

// Overview for the admin dashboard: plan counts, businesses without a plan, revenue, renewals.
// All the maths lives in buildPlanOverview (subscription-utils) so it can be tested on its own.
export const adminPlanOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as never);
    const [plansRes, subsRes, publishedRes, pendingRes] = await Promise.all([
      context.supabase
        .from("plans" as never)
        // "*" so billing_period_months comes along once that column exists (naming it would fail before the SQL is applied)
        .select("*")
        .order("tier_order", { ascending: true }),
      context.supabase
        .from("business_subscriptions" as never)
        .select("id, business_id, plan_id, status, billing_cycle, started_at, expires_at, amount_paid, business:businesses(name, city)")
        .limit(1000),
      context.supabase.from("businesses").select("id, name, city, phone, phone_secondary").eq("status", "published").order("name", { ascending: true }).limit(1000),
      context.supabase.from("businesses").select("id", { count: "exact", head: true }).eq("status", "pending"),
    ]);
    for (const r of [plansRes, subsRes, publishedRes, pendingRes]) {
      if (r.error) throw new Error(r.error.message);
    }
    return buildPlanOverview({
      plans: (plansRes.data ?? []) as unknown as OverviewPlanInput[],
      subs: (subsRes.data ?? []) as unknown as OverviewSubInput[],
      publishedBusinesses: (publishedRes.data ?? []) as unknown as OverviewBusinessInput[],
      pendingCount: pendingRes.count ?? 0,
    });
  });

const subSchema = z.object({
  businessId: z.string().uuid(),
  planId: z.string().uuid(),
  billingCycle: z.enum(["monthly", "yearly"]),
  startedAt: z.string().optional(),
  expiresAt: z.string().optional().nullable(),
  amountPaid: z.number().min(0).optional().nullable(),
  paymentRef: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  status: z.enum(["active", "expired", "pending", "cancelled"]).default("active"),
});

/** The subscriptions a business has RIGHT NOW (status active and not past its expiry), newest first. Admin only. */
export const getActiveSubscriptionsForBusiness = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ businessId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as never);
    const { data: rows, error } = await context.supabase
      .from("business_subscriptions" as never)
      .select("id, expires_at, plans:plan_id(name)")
      .eq("business_id", data.businessId)
      .eq("status", "active")
      .order("started_at", { ascending: false });
    if (error) throw new Error(error.message);
    const now = Date.now();
    return ((rows ?? []) as unknown as Array<{ id: string; expires_at: string | null; plans: { name: string } | null }>)
      .filter((r) => !r.expires_at || new Date(r.expires_at).getTime() > now)
      .map((r) => ({ id: r.id, planName: r.plans?.name ?? "plan", expiresAt: r.expires_at }));
  });

/**
 * A quick-listing owner is waiting for this plan: tell them in the app (the bell) that they can now complete their details.
 * Only for businesses created through the quick form. Never lets a notification problem fail the assignment.
 */
async function notifyQuickLeadOwner(businessId: string, planId: string) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: biz } = await supabaseAdmin.from("businesses").select("owner_id, name, slug, quick_lead").eq("id", businessId).maybeSingle();
    if (!biz || !biz.quick_lead || !biz.owner_id) return;
    const { data: plan } = await supabaseAdmin.from("plans").select("name").eq("id", planId).maybeSingle();
    await supabaseAdmin.from("notifications").insert({
      user_id: biz.owner_id,
      type: "plan_activated",
      title: `Your ${plan?.name ?? ""} plan is active`.replace("  ", " "),
      body: `Complete your business details so ${biz.name} can go live on Kutchi Hub.`,
      link_url: `/business/${biz.slug}/edit`,
      entity_type: "business",
      entity_id: businessId,
    });
  } catch (e) {
    console.error("[notifyQuickLeadOwner] failed", e);
  }
}

export const assignPlanToBusiness = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => subSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as never);
    // New assignments and renewals must record what was paid (editing an old row stays optional).
    if (data.status === "active" && data.amountPaid == null) {
      throw new Error("Amount paid is required");
    }
    // A double-click (or a retry) sends the same assignment twice within moments: return the row just created
    // instead of adding a second identical one.
    {
      const since = new Date(Date.now() - 15_000).toISOString();
      const { data: recent } = await context.supabase
        .from("business_subscriptions" as never)
        .select("*")
        .eq("business_id", data.businessId)
        .eq("plan_id", data.planId)
        .eq("status", data.status)
        .eq("created_by", context.userId)
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(1);
      const dup = (recent as unknown as Array<{ amount_paid: number | null; billing_cycle: string }> | null)?.[0];
      if (dup && Number(dup.amount_paid ?? -1) === Number(data.amountPaid ?? -1) && dup.billing_cycle === data.billingCycle) return dup;
    }
    // insert subscription
    const payload = {
      business_id: data.businessId,
      plan_id: data.planId,
      billing_cycle: data.billingCycle,
      started_at: data.startedAt ? new Date(data.startedAt).toISOString() : new Date().toISOString(),
      expires_at: data.expiresAt ? new Date(data.expiresAt).toISOString() : null,
      amount_paid: data.amountPaid ?? null,
      payment_ref: data.paymentRef ?? null,
      notes: data.notes ?? null,
      status: data.status,
      created_by: context.userId,
    } as never;
    const { data: sub, error } = await context.supabase.from("business_subscriptions" as never).insert(payload).select("*").single();
    if (error) throw new Error(error.message);
    // update business cache
    if (data.status === "active") {
      await context.supabase.from("businesses").update({ current_plan_id: data.planId } as never).eq("id", data.businessId);
      await notifyQuickLeadOwner(data.businessId, data.planId);
    }
    clearPublicCaches(); // a plan decides the order of the public lists: this instance forgets its saved answers at once
    return sub;
  });

const updateSubSchema = z.object({
  id: z.string().uuid(),
  planId: z.string().uuid(),
  billingCycle: z.enum(["monthly", "yearly"]),
  expiresAt: z.string().optional().nullable(),
  amountPaid: z.number().min(0).optional().nullable(),
  paymentRef: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const updateBusinessSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => updateSubSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as never);
    const payload = {
      plan_id: data.planId,
      billing_cycle: data.billingCycle,
      expires_at: data.expiresAt ? new Date(data.expiresAt).toISOString() : null,
      amount_paid: data.amountPaid ?? null,
      payment_ref: data.paymentRef ?? null,
      notes: data.notes ?? null,
    } as never;
    const { data: sub, error } = await context.supabase
      .from("business_subscriptions" as never)
      .update(payload)
      .eq("id", data.id)
      .select("business_id, status")
      .single();
    if (error) throw new Error(error.message);
    const row = sub as unknown as { business_id: string; status: string };
    if (row.status === "active") {
      await context.supabase.from("businesses").update({ current_plan_id: data.planId } as never).eq("id", row.business_id);
    }
    clearPublicCaches(); // a plan decides the order of the public lists: this instance forgets its saved answers at once
    return { success: true };
  });

export const cancelBusinessSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as never);
    const { data: sub, error } = await context.supabase
      .from("business_subscriptions" as never)
      .update({ status: "cancelled" } as never)
      .eq("id", data.id)
      .select("business_id")
      .single();
    if (error) throw new Error(error.message);
    const businessId = (sub as { business_id?: string } | null)?.business_id;
    if (businessId) {
      await context.supabase.from("businesses").update({ current_plan_id: null } as never).eq("id", businessId);
    }
    clearPublicCaches(); // a plan decides the order of the public lists: this instance forgets its saved answers at once
    return { success: true };
  });

/**
 * What the business's plan allows: photos, products and services it may have. Used by the uploader and the managers.
 * Mirrors the database trigger enforce_business_plan_limit: no plan = 5 photos / 3 products / 3 services, a plan value of
 * NULL = those same defaults, a negative value = unlimited (-1 here). Admins are never limited (-1).
 * A value of null means "could not be read": callers keep today's behaviour (nothing extra is blocked).
 */
export const getPlanLimits = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ businessId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const unknown = { photos: null, products: null, services: null, planName: null } as {
      photos: number | null; products: number | null; services: number | null; planName: string | null;
    };
    try {
      const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
      if (isAdmin) return { photos: -1, products: -1, services: -1, planName: null as string | null };
      const { data: biz, error } = await context.supabase
        .from("businesses")
        .select("current_plan_id, plans:current_plan_id(name, max_photos, max_products, max_services)")
        .eq("id", data.businessId)
        .maybeSingle();
      if (error || !biz) return unknown;
      const row = biz as unknown as {
        current_plan_id: string | null;
        plans: { name: string; max_photos: number | null; max_products: number | null; max_services: number | null } | null;
      };
      const free = { photos: 5, products: 3, services: 3 };
      if (!row.current_plan_id) return { ...free, planName: null };
      if (!row.plans) return unknown; // plan row not readable (e.g. a deactivated plan): do not guess
      const pick = (v: number | null, def: number) => (v == null ? def : v < 0 ? -1 : v);
      return {
        photos: pick(row.plans.max_photos, free.photos),
        products: pick(row.plans.max_products, free.products),
        services: pick(row.plans.max_services, free.services),
        planName: row.plans.name,
      };
    } catch {
      return unknown;
    }
  });

// Types
export type PlanRow = {
  id: string;
  name: string;
  slug: string;
  tier_order: number;
  price_monthly: number;
  price_yearly: number;
  description: string | null;
  features: string[];
  color: string | null;
  icon: string | null;
  is_active: boolean;
  is_popular: boolean;
  max_photos: number | null;
  max_products: number | null;
  max_services: number | null;
  max_events: number | null;
  featured_listing: boolean;
  verified_badge: boolean;
  top_ranking: boolean;
  unlimited_leads: boolean;
  priority_support: boolean;
  analytics_access: boolean;
  banner_ad_slots: number;
  /** Product catalog (PDF) included. Missing until the catalog-gold-only SQL is applied. */
  allow_catalog?: boolean;
  /** Months the plan price covers (36 for Silver / Gold / Platinum). Missing until pricing-3yr/01_migration.sql is applied = 12. */
  billing_period_months?: number;
};

export type AdSlotRow = {
  id: string;
  slot_key: string;
  name: string;
  description: string | null;
  price_monthly: number;
  price_yearly: number;
  max_active: number;
  is_active: boolean;
  display_order: number;
};

export type BusinessLite = {
  id: string;
  name: string;
  slug: string;
  city: string | null;
  current_plan_id: string | null;
};

export type SubscriptionRow = {
  id: string;
  business_id: string;
  plan_id: string;
  status: string;
  billing_cycle: string;
  started_at: string;
  expires_at: string | null;
  amount_paid: number | null;
  payment_ref: string | null;
  notes: string | null;
  created_at: string;
  plan?: { name: string; slug: string; color: string | null } | null;
  business?: { name: string; slug: string; city?: string | null; phone?: string | null; phone_secondary?: string | null } | null;
};