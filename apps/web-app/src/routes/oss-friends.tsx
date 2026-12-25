import { createFileRoute } from '@tanstack/react-router';
import { OSSFriendsSection } from '~/components/marketing/oss-friends/oss-friends-section';
import { FooterSection } from '~/components/marketing/sections/footer-section';
import { Navbar } from '~/components/marketing/sections/navbar';
import { seo } from '~/lib/marketing/seo';

export const Route = createFileRoute('/oss-friends')({
  component: OSSFriendsPage,
  head: () =>
    seo({
      path: '/oss-friends',
      title: 'OSS Friends',
    }),
});

function OSSFriendsPage() {
  return (
    <div className="max-w-7xl mx-auto border-x relative">
      <div className="block w-px h-full border-l border-border absolute top-0 left-6 z-10" />
      <div className="block w-px h-full border-r border-border absolute top-0 right-6 z-10" />
      <Navbar />
      <main className="flex flex-col items-center justify-center divide-y divide-border min-h-screen w-full">
        <OSSFriendsSection />
        <FooterSection />
      </main>
    </div>
  );
}
