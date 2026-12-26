'use client';

import { MetricLink } from '@seawatts/analytics';
import { usePaymentsOn } from '@seawatts/stripe/guards/client';
import { Tabs, TabsList, TabsTrigger } from '@seawatts/ui/tabs';
import { usePathname } from 'next/navigation';

const settingsTabs = [
  {
    href: '/app/settings/organization',
    label: 'Organization',
    value: 'organization',
  },
  {
    href: '/app/settings/billing',
    label: 'Billing',
    needsPayments: true,
    value: 'billing',
  },
  // {
  //   href: '/app/settings/referrals',
  //   label: 'Referrals',
  //   value: 'referrals',
  // },
];

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const paymentsOn = usePaymentsOn();
  // One tab is no choice, so the row shows only beside Billing.
  const tabs = settingsTabs.filter((tab) => paymentsOn || !tab.needsPayments);

  // Determine the active tab based on the current pathname
  const activeTab =
    settingsTabs.find(
      (tab) => pathname === tab.href || pathname.startsWith(`${tab.href}/`),
    )?.value || 'team';

  return (
    <div className="flex flex-col gap-6">
      <div className="space-y-2">
        <div className="text-2xl font-bold">Settings</div>
        <div className="text-sm text-muted-foreground">
          {paymentsOn
            ? 'Manage your organization, plan and billing.'
            : 'Manage your organization and its members.'}
        </div>
      </div>

      {tabs.length > 1 && (
        <Tabs value={activeTab}>
          <TabsList>
            {tabs.map((tab) => (
              <TabsTrigger
                asChild
                className="data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm"
                key={tab.value}
                value={tab.value}
              >
                <MetricLink
                  href={tab.href}
                  metric="navigation_settings_tab_clicked"
                >
                  {tab.label}
                </MetricLink>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}

      <div className="flex-1">{children}</div>
    </div>
  );
}
