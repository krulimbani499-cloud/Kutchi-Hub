import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Mail, MessageCircle, Phone } from "lucide-react";
import { H2, InfoPage, P } from "@/components/info/InfoPage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CONTACT_EMAIL, SITE_MAILTO_HREF, SITE_PHONE_DISPLAY, SITE_TEL_HREF, siteWhatsappHref } from "@/lib/contact";
import { BASE_URL, breadcrumbLd, canonical, ldScript } from "@/lib/seo";
import { pageMeta } from "@/lib/seo-landing";

const TITLE = "Contact Us | Kutchi Hub";
const DESCRIPTION = "Call, WhatsApp or email the Kutchi Hub Team, or send an enquiry about listing your business, plans, travel booking or a problem with a listing.";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: pageMeta({ title: TITLE, description: DESCRIPTION, url: canonical("/contact") }),
    links: [{ rel: "canonical", href: canonical("/contact") }],
    scripts: [
      ldScript({
        "@context": "https://schema.org",
        "@type": "ContactPage",
        name: "Contact Kutchi Hub",
        url: canonical("/contact"),
        mainEntity: {
          "@type": "Organization",
          name: "Kutchi Hub",
          url: BASE_URL,
          email: CONTACT_EMAIL,
          telephone: SITE_PHONE_DISPLAY,
          contactPoint: [{ "@type": "ContactPoint", contactType: "customer support", telephone: SITE_PHONE_DISPLAY, email: CONTACT_EMAIL, availableLanguage: ["en", "gu", "hi"], areaServed: "IN" }],
        },
      }),
      ldScript(
        breadcrumbLd([
          { name: "Home", url: "/" },
          { name: "Contact", url: "/contact" },
        ]),
      ),
    ],
  }),
  component: ContactPage,
});

const TOPICS = ["Listing my business", "Plans and pricing", "Travel booking", "A problem with a listing or review", "Something else"] as const;

function ContactPage() {
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [topic, setTopic] = useState<(typeof TOPICS)[number]>(TOPICS[0]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const text = () =>
    [`Hi Kutchi Hub, I have an enquiry.`, `Name: ${name.trim()}`, mobile.trim() ? `Mobile: ${mobile.trim()}` : "", `About: ${topic}`, `Message: ${message.trim()}`].filter(Boolean).join("\n");

  const check = (): boolean => {
    if (name.trim().length < 2) {
      setError("Please enter your name.");
      return false;
    }
    if (message.trim().length < 10) {
      setError("Please write a few words about your enquiry (10 letters at least).");
      return false;
    }
    setError("");
    return true;
  };

  return (
    <InfoPage title="Contact Kutchi Hub" intro="The Kutchi Hub Team replies to every message. Call or WhatsApp is the quickest way; email is best for longer questions.">
      <section>
        <H2>Reach us directly</H2>
        <ul className="grid gap-3 sm:grid-cols-3">
          <li>
            <a href={SITE_TEL_HREF} className="flex min-h-[72px] flex-col justify-center gap-1 rounded-xl border border-border p-3 text-foreground hover:border-primary">
              <span className="flex items-center gap-2 text-sm font-semibold"><Phone className="h-4 w-4 text-[#ff6a00]" aria-hidden /> Call</span>
              <span className="text-sm text-muted-foreground">{SITE_PHONE_DISPLAY}</span>
            </a>
          </li>
          <li>
            <a href={siteWhatsappHref("Hi Kutchi Hub")} target="_blank" rel="noopener noreferrer" className="flex min-h-[72px] flex-col justify-center gap-1 rounded-xl border border-border p-3 text-foreground hover:border-primary">
              <span className="flex items-center gap-2 text-sm font-semibold"><MessageCircle className="h-4 w-4 text-[#25D366]" aria-hidden /> WhatsApp</span>
              <span className="text-sm text-muted-foreground">{SITE_PHONE_DISPLAY}</span>
            </a>
          </li>
          <li>
            <a href={SITE_MAILTO_HREF} className="flex min-h-[72px] flex-col justify-center gap-1 rounded-xl border border-border p-3 text-foreground hover:border-primary">
              <span className="flex items-center gap-2 text-sm font-semibold"><Mail className="h-4 w-4 text-[#ff6a00]" aria-hidden /> Email</span>
              <span className="break-all text-sm text-muted-foreground">{CONTACT_EMAIL}</span>
            </a>
          </li>
        </ul>
        <P>This is the official number and email of Kutchi Hub. We do not publish a street address. Please do not send money to any other number in our name.</P>
      </section>

      <section>
        <H2>Send an enquiry</H2>
        <P>Fill in the form and send it on WhatsApp or by email. Your message opens ready-written in the app, so you can read it before you send it.</P>
        <form className="mt-4 grid gap-3" onSubmit={(e) => e.preventDefault()} noValidate>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="c-name">Your name *</Label>
              <Input id="c-name" autoComplete="name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className="mt-1 h-11" />
            </div>
            <div>
              <Label htmlFor="c-mobile">Mobile number (optional)</Label>
              <Input id="c-mobile" type="tel" inputMode="tel" autoComplete="tel" value={mobile} maxLength={20} onChange={(e) => setMobile(e.target.value)} className="mt-1 h-11" />
            </div>
          </div>
          <div>
            <Label htmlFor="c-topic">What is it about?</Label>
            <select id="c-topic" value={topic} onChange={(e) => setTopic(e.target.value as (typeof TOPICS)[number])} className="mt-1 h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
              {TOPICS.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="c-message">Your message *</Label>
            <Textarea id="c-message" rows={5} value={message} maxLength={1000} onChange={(e) => setMessage(e.target.value)} className="mt-1" />
          </div>
          {error && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              className="h-11 bg-[#25D366] text-black hover:bg-[#1fb958]"
              onClick={() => {
                if (check()) window.open(siteWhatsappHref(text()), "_blank", "noopener,noreferrer");
              }}
            >
              <MessageCircle className="mr-2 h-4 w-4" aria-hidden /> Send on WhatsApp
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={() => {
                if (check()) window.location.href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`Kutchi Hub: ${topic}`)}&body=${encodeURIComponent(text())}`;
              }}
            >
              <Mail className="mr-2 h-4 w-4" aria-hidden /> Send by email
            </Button>
          </div>
        </form>
      </section>

      <section>
        <H2>What to write to us about</H2>
        <P>
          Adding or updating a business listing, choosing a plan, a travel booking enquiry, a wrong detail on a listing, a review you want us to look at,
          or deleting your account. For a business listing please tell us the business name and the city so we can find it quickly.
        </P>
      </section>
    </InfoPage>
  );
}
