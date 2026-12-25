import { createFileRoute, Link } from "@tanstack/react-router";
import { H2, InfoPage, P, UL } from "@/components/info/InfoPage";
import { breadcrumbLd, canonical, ldScript } from "@/lib/seo";
import { pageMeta } from "@/lib/seo-landing";
import { CONTACT_EMAIL } from "@/lib/contact";

const TITLE = "Disclaimer | Kutchi Hub";
const DESCRIPTION = "What Kutchi Hub does and does not promise: listings are supplied by businesses, reviews are opinions, and every deal is between you and the business.";

export const Route = createFileRoute("/disclaimer")({
  head: () => ({
    meta: pageMeta({ title: TITLE, description: DESCRIPTION, url: canonical("/disclaimer") }),
    links: [{ rel: "canonical", href: canonical("/disclaimer") }],
    scripts: [
      ldScript(
        breadcrumbLd([
          { name: "Home", url: "/" },
          { name: "Disclaimer", url: "/disclaimer" },
        ]),
      ),
    ],
  }),
  component: DisclaimerPage,
});

function DisclaimerPage() {
  return (
    <InfoPage title="Disclaimer" updated="25 December 2026" intro="Please read this page before you rely on anything you find on Kutchi Hub. It explains, in plain words, the limits of what a directory can promise.">
      <section>
        <H2>Listings are provided by businesses</H2>
        <P>
          The name, address, phone number, opening hours, photos, descriptions, products and offers on a listing are entered by the business owner or by
          our team on the owner&apos;s behalf. We check new listings before they go live, but we do not visit every business and we cannot check every
          detail. Numbers, timings and prices change. Please confirm the details with the business before you travel, pay or place an order.
        </P>
      </section>

      <section>
        <H2>Reviews and ratings are opinions</H2>
        <P>
          Ratings and reviews are written by users and reflect their own experience. They are not statements of fact by Kutchi Hub, and they are not a
          certificate of quality. We remove reviews that break our rules, but we cannot confirm every review.
        </P>
      </section>

      <section>
        <H2>The Verified badge</H2>
        <P>
          A Verified badge is applied by the Kutchi Hub Team, and some paid plans include it. It means certain details were checked or that the business holds a plan with the badge; it does not guarantee the quality
          of the products or services, the behaviour of the owner, or that the business will always meet your expectations.
        </P>
      </section>

      <section>
        <H2>Your dealings are with the business</H2>
        <P>
          Kutchi Hub is a directory and a way to get in touch. Any purchase, booking, payment, advice or agreement is between you and the business. Kutchi Hub
          is not responsible for the goods, the services, the delivery, the refunds or the advice of a listed business. Take the usual care: ask for a bill,
          compare quotes, and do not send money to someone you have not checked.
        </P>
      </section>

      <section>
        <H2>Professional information</H2>
        <P>
          Listings and articles about doctors, hospitals, lawyers, accountants, financial advisers and insurance are for information only. They are not
          medical, legal, tax or financial advice. Please talk to a qualified professional about your own situation.
        </P>
      </section>

      <section>
        <H2>Travel enquiries</H2>
        <P>
          When you send a travel enquiry, our team contacts you and arranges the booking by hand. Prices and availability are confirmed on the call and can
          change until a booking is made. Nothing is paid through the website. The ticket or booking is subject to the rules of the airline, railway, bus
          operator or hotel.
        </P>
      </section>

      <section>
        <H2>External links and advertisements</H2>
        <UL>
          <li>Links to other websites are for convenience. We do not control those websites and are not responsible for what is on them.</li>
          <li>Advertisements shown by Google AdSense are chosen by Google. An ad is not a recommendation or an endorsement by Kutchi Hub. See the <Link to="/privacy" className="text-primary underline">privacy policy</Link> for how ads work.</li>
        </UL>
      </section>

      <section>
        <H2>Found something wrong?</H2>
        <P>
          Tell us and we will look at it. Use the report option on a listing or review, or write to{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="text-primary underline">{CONTACT_EMAIL}</a>. Our full <Link to="/terms" className="text-primary underline">terms of use</Link> are on their own page.
        </P>
      </section>
    </InfoPage>
  );
}
