import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ExternalLink, Menu } from "lucide-react";
import { BrandLogo } from "@/components/common/BrandLogo";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { Modal } from "@/components/common/Modal";
import { NavbarUserMenu } from "@/components/common/navbar/NavbarUserMenu";
import { authService } from "@/features/auth/services/auth.service";
import { useAuthStore } from "@/features/auth/store/auth.store";
import { getDashboardNavLabel, isNavItemActive } from "./dashboardNavigation";
import { NavPendingBadge } from "./NavPendingBadge";
import type { DashboardNavItem } from "./dashboard.types";

interface AdminTopbarProps {
  navItems: DashboardNavItem[];
  sidebarCollapsed: boolean;
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
  userAvatar?: string | null;
}

/** Thanh trên của khu quản trị: gọn, không mang liên kết của trang giới thiệu. */
export function AdminTopbar({ navItems, sidebarCollapsed, menuOpen, onMenuOpenChange, userAvatar }: AdminTopbarProps) {
  const user = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const logout = async () => {
    try {
      setLoggingOut(true);
      await authService.logout();
      navigate("/", { replace: true });
    } finally {
      setLoggingOut(false);
      setConfirmLogout(false);
    }
  };

  return (
    <header className={`fixed inset-x-0 top-0 z-[70] flex h-16 items-center gap-3 border-b border-outline-variant/40 bg-surface-container-lowest px-3 sm:px-5 ${sidebarCollapsed ? "lg:left-20" : "lg:left-72"}`}>
      <button
        type="button"
        onClick={() => onMenuOpenChange(true)}
        aria-label="Mở menu quản trị"
        aria-expanded={menuOpen}
        className="grid size-11 shrink-0 place-items-center rounded-xl text-primary hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-primary lg:hidden"
      >
        <Menu aria-hidden="true" size={24} />
      </button>
      <div className="min-w-0 lg:hidden"><BrandLogo compact to="/admin" /></div>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <Link to="/" className="hidden min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-on-surface-variant hover:bg-surface-container-low hover:text-primary sm:inline-flex">
          <ExternalLink aria-hidden="true" size={18} />
          Xem trang chủ
        </Link>
        <NavbarUserMenu
          isAuthenticated={isAuthenticated}
          currentRole="ADMIN"
          user={user}
          avatar={userAvatar || user?.avatar}
          onBookService={() => navigate("/customer/bookings/new")}
          onRequestLogout={() => setConfirmLogout(true)}
        />
      </div>

      <Modal open={menuOpen} title="Menu quản trị" onClose={() => onMenuOpenChange(false)} placement="side" compact>
        <nav aria-label="Điều hướng quản trị" className="flex flex-col gap-0.5">
          {navItems.map((item, index) => {
            const active = isNavItemActive(pathname, item);
            return (
              <div key={item.path}>
                {item.group !== navItems[index - 1]?.group && (
                  <p className={`px-3 pb-1 text-label-sm text-on-surface-variant ${index > 0 ? "pt-3" : ""}`}>{item.group}</p>
                )}
                <Link
                  to={item.path}
                  onClick={() => onMenuOpenChange(false)}
                  aria-current={active ? "page" : undefined}
                  aria-label={getDashboardNavLabel(item)}
                  className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium ${active ? "bg-primary text-on-primary" : "text-on-surface hover:bg-surface-container-low"}`}
                >
                  <item.icon aria-hidden="true" size={20} />
                  <span className="min-w-0 flex-1">{item.label}</span>
                  <NavPendingBadge count={item.pendingCount} stale={item.pendingStale} />
                </Link>
              </div>
            );
          })}
          <Link to="/" onClick={() => onMenuOpenChange(false)} className="mt-3 flex min-h-11 items-center gap-3 border-t border-outline-variant/40 px-3 pt-2 text-sm font-medium text-primary">
            <ExternalLink aria-hidden="true" size={20} />
            Xem trang chủ
          </Link>
        </nav>
      </Modal>

      <ConfirmDialog
        open={confirmLogout}
        title="Xác nhận đăng xuất"
        message="Bạn có chắc chắn muốn đăng xuất khỏi tài khoản hiện tại?"
        variant="danger"
        confirmLabel="Đăng xuất"
        busy={loggingOut}
        onCancel={() => setConfirmLogout(false)}
        onConfirm={() => void logout()}
      />
    </header>
  );
}
