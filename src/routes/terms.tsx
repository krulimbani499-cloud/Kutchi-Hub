import { createFileRoute, Link } from "@tanstack/react-router";
import { H2, InfoPage, P, UL } from "@/components/info/InfoPage";
import { breadcrumbLd, canonical, ldScript } from "@/lib/seo";
import { pageMeta } from "@/lib/seo-landing";
import { CONTACT_EMAIL } from "@/lib/contact";

const TITLE = "Terms of Use | Kutchi Hub";
const DESCRIPTION = "The rules for using Kutchi Hub: browsing the directory, listing a business, writing reviews, paid plans and what we expect from every user.";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: pageMeta({ title: TITLE, description: DESCRIPTION, url: canonical("/terms") }),
    links: [{ rel: "canonical", href: canonical("/terms") }],
    scripts: [
      ldScript(
        breadcrumbLd([
          { name: "Home", url: "/" },
          { name: "Terms of Use", url: "/terms" },
        ]),
      ),
    ],
  }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <InfoPage title="Terms of Use" updated="25 December 2026" intro="These terms explain how Kutchi Hub (kutchihub.com and the Kutchi Hub apps) may be used. By using the website or the apps you agree to them. If you do not agree, please do not use the service.">
      <section>
        <H2>1. Who runs Kutchi Hub</H2>
        <P>
          Kutchi Hub is operated by the Kutchi Hub Team, Kapadvanj, Gujarat, India. You can reach us at{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="text-primary underline">{CONTACT_EMAIL}</a> or through the <Link to="/contact" className="text-primary underline">contact page</Link>.
        </P>
      </section>

      <section>
        <H2>2. What the service is</H2>
        <P>
          Kutchi Hub is a directory. It publishes information about businesses and helps customers contact them. Kutchi Hub is not a party to any sale,
          purchase, booking or agreement between a customer and a business, and it does not deliver goods or perform the services that are listed.
          Travel enquiries sent through the travel desk are handled by our team by hand, and nothing is paid or booked through the website itself.
        </P>
      </section>

      <section>
        <H2>3. Using the website and apps</H2>
        <P>You may use Kutchi Hub only for lawful purposes. You agree that you will not:</P>
        <UL>
          <li>post false, misleading, abusive, hateful or illegal content, or content that infringes another person&apos;s rights;</li>
          <li>list a business you do not own or are not allowed to represent, or list the same business again and again;</li>
          <li>write reviews for a business you have no experience with, write reviews in exchange for payment or favours, or review your own business;</li>
          <li>copy the directory in bulk, scrape it, or use it to send unwanted messages or advertisements to the businesses or users listed;</li>
          <li>try to break, overload or gain unauthorised access to the service, or to other people&apos;s accounts.</li>
        </UL>
      </section>

      <section>
        <H2>4. Accounts</H2>
        <P>
          Some features, such as listing a business, saving favourites or writing a review, need an account. You are responsible for the details you give and
          for what happens under your account. Please keep your sign-in details to yourself. Kutchi Hub is meant for people aged 18 and over. You can delete
          your account at any time on the <Link to="/delete-account" className="text-primary underline">delete account</Link> page.
        </P>
      </section>

      <section>
        <H2>5. Listing a business</H2>
        <UL>
          <li>You confirm that the details you submit are true, that you are the owner or an authorised representative, and that you have the right to use the photos and text you upload.</li>
          <li>Every listing is reviewed by the Kutchi Hub Team before it is published. We may refuse, edit, hide or remove a listing that is incomplete, inaccurate, duplicated or against these terms, and we may do so without notice when needed to protect users.</li>
          <li>Listing details are shown publicly. Your listing may appear on category, city and search pages and in search engines.</li>
          <li>You are responsible for keeping your phone number, address, opening hours and offers up to date.</li>
          <li>The &ldquo;Verified&rdquo; badge is applied by our team (and is included in some paid plans). It is not a guarantee of quality and can be removed.</li>
        </UL>
      </section>

      <section>
        <H2>6. Reviews and user content</H2>
        <P>
          Reviews and other content written by users are the opinion of the writer, not of Kutchi Hub. You keep the rights to what you write, and you give
          Kutchi Hub a free, non-exclusive licence to display it on the service for as long as it is online. We may remove content that breaks these terms or
          that a business or user reports to us with a good reason.
        </P>
      </section>

      <section>
        <H2>7. Paid plans and advertising</H2>
        <P>
          Business owners may buy a plan that gives a listing extra features. The features, duration and price of a plan are shown or told to you before you
          pay, and a plan starts only after our team has activated it. A plan does not change reviews. Plans and advertising slots end on
          the date agreed; if a plan ends, the extra features stop. We may change plans and prices for new purchases at any time. The website may also show
          advertising from third parties such as Google AdSense, as described in the <Link to="/privacy" className="text-primary underline">privacy policy</Link>.
        </P>
      </section>

      <section>
        <H2>8. Accuracy, links and availability</H2>
        <P>
          Information in listings is provided by businesses and users. We try to keep the directory useful but do not promise that it is complete, current
          or free of errors; see the <Link to="/disclaimer" className="text-primary underline">disclaimer</Link>. The service may contain links to other websites that we do not control. We may
          change, pause or stop any part of the service at any time, for example for maintenance.
        </P>
      </section>

      <section>
        <H2>9. Limit of our responsibility</H2>
        <P>
          Kutchi Hub is provided &ldquo;as it is&rdquo;. To the extent the law allows, the Kutchi Hub Team is not responsible for any loss that comes from
          dealings between users and listed businesses, from relying on a listing or a review, or from the service being unavailable. Nothing in these terms
          limits a right you have under the law that cannot be limited.
        </P>
      </section>

      <section>
        <H2>10. Ending your use</H2>
        <P>
          You may stop using Kutchi Hub whenever you like. We may suspend or end the access of anyone who breaks these terms. Parts of these terms that by
          their nature should continue, such as the licence to reviews already published and the limit of responsibility, continue after that.
        </P>
      </section>

      <section>
        <H2>11. Changes and governing law</H2>
        <P>
          We may update these terms and will change the date above when we do; using the service after that means you accept the new version. These terms are
          governed by the laws of India, and disputes are subject to the courts of Gujarat, India.
        </P>
      </section>

      <section>
        <H2>12. Contact</H2>
        <P>Questions about these terms? Write to <a href={`mailto:${CONTACT_EMAIL}`} className="text-primary underline">{CONTACT_EMAIL}</a>.</P>
      </section>
    </InfoPage>
  );
}
