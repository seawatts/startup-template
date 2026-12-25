import { createFileRoute } from '@tanstack/react-router';
import { BentoSection } from '~/components/marketing/sections/bento-section';
import { CTASection } from '~/components/marketing/sections/cta-section';
import { FAQSection } from '~/components/marketing/sections/faq-section';
import { FooterSection } from '~/components/marketing/sections/footer-section';
import { GrowthSection } from '~/components/marketing/sections/growth-section';
import { HeroSection } from '~/components/marketing/sections/hero-section';
import { Navbar } from '~/components/marketing/sections/navbar';
import { siteConfig } from '~/lib/marketing/config';
import { seo } from '~/lib/marketing/seo';

// The home page, built ahead as HTML (vite.config.ts).
export const Route = createFileRoute('/')({
  component: Home,
  head: () =>
    seo({
      description:
        'Production-ready monorepo template for building startups with AI-powered development workflows.',
      path: '/',
      title: 'AI-Powered Startup Template',
    }),
});

function Home() {
  return (
    <div className="max-w-7xl mx-auto border-x relative">
      <div className="block w-px h-full border-l border-border absolute top-0 left-6 z-10" />
      <div className="block w-px h-full border-r border-border absolute top-0 right-6 z-10" />
      <Navbar navs={siteConfig.nav.links} />
      <main className="flex flex-col items-center justify-center divide-y divide-border min-h-screen w-full">
        <HeroSection />
        {/* <CompanyShowcase /> */}
        <BentoSection />
        {/* <QuoteSection /> */}
        {/* <FeatureSection /> */}
        <GrowthSection />
        {/* <PricingSection /> */}
        {/* <TestimonialSection /> */}
        <FAQSection />
        <CTASection />
        <FooterSection />
      </main>
    </div>
  );
}
