import { createFileRoute, Link } from "@tanstack/react-router";
import { BASE_URL } from "@/lib/seo";
import { CONTACT_EMAIL } from "@/lib/contact";

const DESCRIPTION =
  "How Kutchi Hub collects, uses and protects your information, and how to delete your account.";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — Kutchi Hub" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Privacy Policy — Kutchi Hub" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:url", content: `${BASE_URL}/privacy` },
    ],
    links: [{ rel: "canonical", href: `${BASE_URL}/privacy` }],
  }),
  component: PrivacyPage,
});

const Email = () => (
  <a href={`mailto:${CONTACT_EMAIL}`} className="text-primary underline">
    {CONTACT_EMAIL}
  </a>
);

const H2 = ({ children }: { children: React.ReactNode }) => (
  <h2 className="mb-2 text-lg font-semibold text-foreground">{children}</h2>
);

function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="mb-2 text-2xl font-bold text-foreground">Privacy Policy</h1>
      <p className="mb-6 text-sm text-muted-foreground">Last updated: 16 December 2026</p>
      <div className="space-y-6 rounded-2xl border border-border bg-card p-5 text-muted-foreground sm:p-6">
        <section>
          <H2>Who we are</H2>
          <p>
            Kutchi Hub (kutchihub.com) is operated by the Kutchi Hub Team, Kapadvanj, Gujarat, India.
            Contact: <Email />
          </p>
        </section>

        <section>
          <H2>What we collect</H2>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong className="text-foreground">Account details:</strong> name, email address. Passwords are handled
              securely by our authentication provider; we never see them.
            </li>
            <li>
              <strong className="text-foreground">Business listing details you submit:</strong> business name, address,
              phone, WhatsApp, photos, Google Maps link, hours, description.
            </li>
            <li>
              <strong className="text-foreground">Reviews and saved businesses.</strong>
            </li>
            <li>
              <strong className="text-foreground">Location:</strong> only if you allow it, used to show nearby
              businesses.
            </li>
          </ul>
        </section>

        <section>
          <H2>How we use it</H2>
          <p>
            To run your account, show business listings, verify submitted businesses, and contact you about your
            listing.
          </p>
        </section>

        <section>
          <H2>Public information</H2>
          <p>Business listing details are shown publicly — that is the purpose of the directory.</p>
        </section>

        <section>
          <H2>Sharing</H2>
          <p>
            We do not sell your data. We use trusted service providers to run the platform: Supabase (database, login
            and file storage, servers in Mumbai, India), Cloudflare (website hosting), Zoho (email), and Google Maps Platform (to
            find places: the text you type in the city search and, only if you allow location access, your location
            are sent to Google to find your city or town), and Google AdSense (to show ads, see below). We may disclose data if required by law.
          </p>
        </section>

        <section>
          <H2>Advertising (Google AdSense)</H2>
          <p>
            Kutchi Hub uses Google AdSense to show ads on the website. Third-party vendors, including Google, use cookies
            to serve ads based on a user&apos;s prior visits to this website or other websites. Google&apos;s use of
            advertising cookies enables it and its partners to serve ads based on visits to this and/or other sites on the
            Internet.
          </p>
          <p className="mt-2">
            You can opt out of personalised advertising in{" "}
            <a href="https://adssettings.google.com" target="_blank" rel="noopener noreferrer" className="text-primary underline">
              Google Ads Settings
            </a>
            , and you can learn more at{" "}
            <a href="https://www.aboutads.info" target="_blank" rel="noopener noreferrer" className="text-primary underline">
              www.aboutads.info
            </a>
            . To see how Google uses information from sites or apps that use its services, read{" "}
            <a
              href="https://policies.google.com/technologies/partner-sites"
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline"
            >
              How Google uses information from sites or apps that use our services
            </a>
            .
          </p>
        </section>

        <section>
          <H2>Deleting your data</H2>
          <p>
            You can delete your account anytime — see{" "}
            <Link to="/delete-account" className="text-primary underline">
              /delete-account
            </Link>
            . In the app or on the website the deletion happens straight away; if you cannot sign in, tell us and we do it within 7 days.
            Business listings owned by the account are archived (hidden, not deleted), subscription and payment records are kept for up to
            8 years because accounting and tax law requires it, and minimal technical logs are kept for up to 30 days. The page lists exactly
            what is deleted and what is kept.
          </p>
        </section>

        <section>
          <H2>Children</H2>
          <p>Kutchi Hub is not intended for users under 18.</p>
        </section>

        <section>
          <H2>Changes</H2>
          <p>We may update this policy and will change the date above when we do.</p>
        </section>

        <section>
          <H2>Contact</H2>
          <p>
            Kutchi Hub Team, Kapadvanj, Gujarat – <Email />
          </p>
        </section>
      </div>
    </div>
  );
}
