import { LinkButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { pageWrap } from "@/lib/ui/styles";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main id="content" className={pageWrap}>
      <PageHeader title="We couldn't find that page" />
      <Card tone="highlight" as="section">
        <p>The page may have moved, or the link may be wrong. Let&apos;s get you back on track.</p>
        <div className="mt-4">
          <LinkButton href="/">Back to home</LinkButton>
        </div>
      </Card>
    </main>
  );
}
