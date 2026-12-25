import { createFileRoute, Link } from "@tanstack/react-router";
import { H2, InfoPage, P, UL } from "@/components/info/InfoPage";
import { BASE_URL, breadcrumbLd, canonical, ldScript } from "@/lib/seo";
import { pageMeta } from "@/lib/seo-landing";
import { CONTACT_EMAIL } from "@/lib/contact";

const TITLE = "About Us | Kutchi Hub";
const DESCRIPTION =
  "Kutchi Hub is a business directory for the Kutch Kadva Patidar Samaj: how listings are checked, who it is for, and why the Kutchi Hub Team built it.";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: pageMeta({ title: TITLE, description: DESCRIPTION, url: canonical("/about") }),
    links: [{ rel: "canonical", href: canonical("/about") }],
    scripts: [
      ldScript({
        "@context": "https://schema.org",
        "@type": "AboutPage",
        name: "About Kutchi Hub",
        url: canonical("/about"),
        description: DESCRIPTION,
        about: { "@type": "Organization", name: "Kutchi Hub", url: BASE_URL },
      }),
      ldScript(
        breadcrumbLd([
          { name: "Home", url: "/" },
          { name: "About", url: "/about" },
        ]),
      ),
    ],
  }),
  component: AboutPage,
});

function AboutPage() {
  return (
    <InfoPage title="About Kutchi Hub" intro="Kutchi Hub is a free-to-browse business directory made for the Kutch Kadva Patidar Samaj. It helps people find trusted businesses run by their own community, and it helps those businesses be found.">
      <section>
        <H2>What Kutchi Hub is</H2>
        <P>
          Kutchi Hub is an online directory of businesses, professionals and services owned by members of the Kutch Kadva Patidar Samaj. Each listing shows
          what the business does, where it is, how to call or WhatsApp it, its opening hours, photos, and reviews written by customers. You can browse by
          category (for example building materials, furniture, doctors or restaurants), by city, or search by name.
        </P>
        <P>
          The directory is available on the website at kutchihub.com and as an app for Android and iPhone. Besides listings, Kutchi Hub also has a
          community <Link to="/events" className="text-primary underline">events</Link> page, a <Link to="/travel" className="text-primary underline">travel desk</Link> where our team helps book
          trains, flights, buses, hotels and holiday packages, and a <Link to="/blog" className="text-primary underline">blog</Link> with practical articles for local businesses and customers.
        </P>
      </section>

      <section>
        <H2>Who it is for</H2>
        <P>Kutchi Hub serves two groups of people, and both matter equally to us.</P>
        <UL>
          <li>
            <strong className="text-foreground">Customers from the samaj</strong> who want to buy a product or hire a service and would like to start with
            someone from their own community: a supplier in another city, a doctor in a new town, a contractor for a home, a caterer for a wedding.
          </li>
          <li>
            <strong className="text-foreground">Business owners</strong> from the samaj, from a one-person workshop to a factory, who want an honest,
            findable page for their business without having to build and pay for a website of their own.
          </li>
        </UL>
      </section>

      <section>
        <H2>How listings are checked</H2>
        <P>We do not publish a listing the moment it is submitted. Every new business goes through the same steps:</P>
        <UL>
          <li>The owner sends the listing with the business name, category, city, address, phone number and a description.</li>
          <li>A member of the Kutchi Hub Team reviews it. Listings that are incomplete, duplicated, or that do not look like a real business are sent back or declined.</li>
          <li>Once approved, the listing goes live and appears in its category and city pages.</li>
          <li>A &ldquo;Verified&rdquo; badge is applied by our team to a business; an owner cannot switch it on for themselves. Some paid plans include the badge, and the plan descriptions say so.</li>
          <li>Customers can leave a rating and a review on a listing. Reviews can be reported, and the team looks at reported reviews and removes those that break our rules.</li>
        </UL>
        <P>
          We cannot promise that every detail of every listing is perfect, because businesses change their numbers, timings and prices. That is why every
          listing page has a report option, and why we ask owners to keep their details current. Read our <Link to="/disclaimer" className="text-primary underline">disclaimer</Link> for
          what the directory does and does not guarantee.
        </P>
      </section>

      <section>
        <H2>Why the Kutchi Hub Team built it</H2>
        <P>
          Kutchi Hub is built and run by the Kutchi Hub Team in Kapadvanj, Gujarat. We noticed that the businesses of the Kutch Kadva Patidar Samaj are
          spread across many towns and states, and that a customer who wanted to support a community business usually had to rely on a forwarded
          WhatsApp message or a friend&apos;s memory. Good businesses were hard to find, and honest customers had no easy way to say so in public.
        </P>
        <P>
          Our mission is simple: when a member of the samaj needs a product or a service, they should be able to find a trustworthy business from their own
          community within a minute, see real details and real reviews, and contact the owner directly. We want small and medium businesses of the samaj to
          grow because customers can reach them, not because they can spend the most on advertising.
        </P>
        <P>
          We keep the people behind the directory private on purpose: Kutchi Hub is about the businesses it lists, so questions go to the team through the
          official contact channels on our <Link to="/contact" className="text-primary underline">contact page</Link>, and not to anyone&apos;s personal number.
        </P>
      </section>

      <section>
        <H2>How Kutchi Hub earns, and how we stay independent</H2>
        <P>
          Browsing the directory is free for customers. Business owners can add their business and choose a plan that gives a listing more room, such as more
          photos and a higher place in lists. A paid plan never changes a business&apos;s reviews. The website may also show
          advertisements from Google AdSense; these are labelled as ads and are not recommendations from us. The details of the data we collect are in the{" "}
          <Link to="/privacy" className="text-primary underline">privacy policy</Link>.
        </P>
      </section>

      <section>
        <H2>Get in touch</H2>
        <P>
          Do you run a business of the samaj and want it listed, or did you find something wrong on a page? Write to{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="text-primary underline">{CONTACT_EMAIL}</a>, message us on WhatsApp, or use the{" "}
          <Link to="/contact" className="text-primary underline">contact page</Link>. You can also read our <Link to="/terms" className="text-primary underline">terms of use</Link>.
        </P>
      </section>
    </InfoPage>
  );
}
