import { AdminPageTitle } from "@/features/admin/components/shared/AdminPageHeader";
import type { ReactNode } from "react";

export function PromotionHeader({ actions, tabs, children }: {
  actions?: ReactNode;
  tabs: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <header className="admin-page-header"><div><AdminPageTitle title="Quản lý khuyến mãi" /></div></header>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        {tabs}
        {actions && <div className="ml-auto flex flex-wrap items-center gap-2 [&>button]:min-h-11 [&>button]:min-w-11 [&>button]:self-center [&>button]:px-3 [&>button]:py-2 [&>button]:shadow-none">{actions}</div>}
      </div>
      <div className="min-w-0 space-y-4">{children}</div>
    </>
  );
}
