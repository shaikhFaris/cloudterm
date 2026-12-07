'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { dashboardRoutes } from '@/lib/dashboard-routes';

import { NavMain } from '@/components/nav-main';
import { NavUser } from '@/components/nav-user';
import type { AuthUser } from '@/lib/auth-types';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar';
import { GalleryVerticalEndIcon } from 'lucide-react';

export function AppSidebar({
  user,
  ...props
}: React.ComponentProps<typeof Sidebar> & { user: AuthUser }) {
  const pathname = usePathname();

  return (
    <Sidebar collapsible="offcanvas" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              className="data-[slot=sidebar-menu-button]:p-1.5!"
              render={<Link href={dashboardRoutes.home.href} aria-current={pathname === dashboardRoutes.home.href ? 'page' : undefined} />}
            >
              <div className="bg-primary text-primary-foreground size-6 flex items-center justify-center rounded-md">
                <GalleryVerticalEndIcon className="size-4" aria-hidden="true" />
              </div>
              <span className="text-base font-semibold">CloudTerm</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <NavMain />
      </SidebarContent>
      <SidebarFooter>
        <NavUser
          user={{ name: user.email.split('@')[0] || user.email, email: user.email, avatar: '' }}
        />
      </SidebarFooter>
    </Sidebar>
  );
}
