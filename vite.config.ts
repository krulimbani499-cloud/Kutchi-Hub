// Hosting: Cloudflare Workers with Static Assets (wrangler.jsonc). The build is made by the Cloudflare Vite plugin: no Nitro.
// The Lovable wrapper stays (it adds Tailwind, tsconfig paths, TanStack Start and React, and keeps the Lovable preview working);
// `nitro: false` switches off its deploy plugin, and the Cloudflare plugin is put FIRST in the plugin list below.
import { execSync } from "node:child_process";
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { loadEnv } from "vite";

/**
 * The commit being built: the first 7 characters, sent as the x-build header of every page (src/server.ts). The CI variable when
 * there is one (Cloudflare Workers Builds, GitHub Actions), else git. "-dirty" = built with changes that are not committed.
 */
function buildId(): string {
  const fromCi = process.env.WORKERS_CI_COMMIT_SHA || process.env.GITHUB_SHA || process.env.CF_PAGES_COMMIT_SHA;
  if (fromCi) return fromCi.slice(0, 7);
  try {
    const run = (cmd: string) => execSync(cmd, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
    return run("git rev-parse --short=7 HEAD") + (run("git status --porcelain") ? "-dirty" : "");
  } catch {
    return "local";
  }
}

/**
 * Cloudflare Web Analytics token (a public value: it is in the page for everybody). Read at build time from the environment of the
 * build (a Cloudflare build variable / CI variable) or from .env. Anything that is not a plain token is ignored = no beacon.
 */
function analyticsToken(mode: string): string {
  const token = (process.env.CF_WEB_ANALYTICS_TOKEN || loadEnv(mode, process.cwd(), "").CF_WEB_ANALYTICS_TOKEN || "").trim();
  return /^[A-Za-z0-9]{16,64}$/.test(token) ? token : "";
}

const lovable = defineConfig({ nitro: false });

export default async (env: Parameters<typeof lovable>[0]) => {
  const config = await lovable(env);
  // Compile-time constants: the build id (x-build header) and the analytics token.
  config.define = { ...config.define, __BUILD_ID__: JSON.stringify(buildId()), __CF_WA_TOKEN__: JSON.stringify(analyticsToken(env.mode)) };
  return { ...config, plugins: [cloudflare({ viteEnvironment: { name: "ssr" } }), ...(config.plugins ?? [])] };
};
