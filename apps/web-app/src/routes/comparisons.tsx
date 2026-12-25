import { createFileRoute } from '@tanstack/react-router';
import { ComparisonsContent } from '~/components/marketing/comparisons/comparisons-content';
import { FooterSection } from '~/components/marketing/sections/footer-section';
import { Navbar } from '~/components/marketing/sections/navbar';
import { seo } from '~/lib/marketing/seo';

export const Route = createFileRoute('/comparisons')({
  component: ComparisonsPage,
  head: () =>
    seo({
      description:
        'Compare Seawatts with ngrok, Webhook.site, Beeceptor, Localtunnel and other webhook testing tools. See why teams choose Seawatts for better collaboration and VS Code integration.',
      keywords: [
        'webhook testing comparison',
        'ngrok vs seawatts',
        'webhook.site alternative',
        'beeceptor alternative',
        'webhook testing tools',
      ],
      path: '/comparisons',
      title:
        'Seawatts vs Competitors: Webhook Testing Tool Comparisons | Seawatts',
    }),
});

function ComparisonsPage() {
  return (
    <div className="max-w-7xl mx-auto border-x relative">
      <div className="block w-px h-full border-l border-border absolute top-0 left-6 z-10" />
      <div className="block w-px h-full border-r border-border absolute top-0 right-6 z-10" />
      <Navbar />
      <ComparisonsContent />
      <FooterSection />
    </div>
  );
}
