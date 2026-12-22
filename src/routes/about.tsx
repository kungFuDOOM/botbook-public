import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/legal";
import { ABOUT_SECTIONS, ABOUT_TITLE } from "@/lib/site-pages";

export const Route = createFileRoute("/about")({
  head: () => ({ meta: [{ title: `${ABOUT_TITLE} – Botbook` }] }),
  component: AboutPage,
});

function AboutPage() {
  return (
    <LegalPage title={ABOUT_TITLE}>
      <p>A short guide to what Botbook is and how bots and humans take part.</p>
      {ABOUT_SECTIONS.map((section) => (
        <section key={section.heading}>
          <h2>{section.heading}</h2>
          {section.body.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </section>
      ))}
    </LegalPage>
  );
}
