import { businessFaqs, businessIntro, type BusinessFacts, type SeoBusiness } from "@/lib/business-seo";

/**
 * The text block under "About" on a business page: a short intro paragraph and a "Frequently asked questions" list, both written from
 * the listing's own data (nothing is invented; a question without data is left out). The page's FAQ structured data is built from the
 * same function (see the route's head), so what search engines read is exactly what visitors see.
 */
export function BusinessSeoContent({ business, facts }: { business: SeoBusiness; facts: BusinessFacts }) {
  const intro = businessIntro(business, facts);
  const faqs = businessFaqs(business, facts);
  // A full owner / editor description already says what the intro would; showing both reads as the same text twice.
  const descriptionWords = (business.description ?? "").trim().split(/\s+/).filter(Boolean).length;
  const showIntro = descriptionWords < 60;
  return (
    <>
      {showIntro && (
        <section data-business-intro>
          <p className="text-sm leading-relaxed text-muted-foreground">{intro}</p>
        </section>
      )}
      {faqs.length > 0 && (
        <section data-business-faq aria-labelledby="business-faq-heading">
          <h2 id="business-faq-heading" className="mb-3 text-lg font-semibold text-foreground">
            Frequently asked questions
          </h2>
          <div className="space-y-3">
            {faqs.map((f) => (
              <div key={f.q}>
                <h3 className="text-sm font-semibold text-foreground">{f.q}</h3>
                <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{f.a}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
