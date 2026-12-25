import { createFileRoute, Outlet } from '@tanstack/react-router';
import { FooterSection } from '~/components/marketing/sections/footer-section';
import { Navbar } from '~/components/marketing/sections/navbar';
import { siteConfig } from '~/lib/marketing/config';

export const Route = createFileRoute('/blog')({ component: BlogLayout });

function BlogLayout() {
  return (
    <>
      <Navbar navs={siteConfig.nav.links} />
      <main>
        <Outlet />
      </main>
      <FooterSection />
    </>
  );
}
