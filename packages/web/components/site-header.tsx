'use client';

import { usePathname } from 'next/navigation';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { getDashboardPageTitle } from '@/lib/dashboard-routes';

export function SiteHeader() {
  const title = getDashboardPageTitle(usePathname());

  return (
    <header className="flex h-(--header-height) shrink-0 items-center gap-2 border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height)">
      <div className="flex w-full items-center gap-1 px-4 lg:gap-2 lg:px-6">
        <SidebarTrigger className="-ml-1" />
        <span className="text-base font-medium">{title}</span>
      </div>
    </header>
  );
}
