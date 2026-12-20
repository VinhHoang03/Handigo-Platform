import { Link } from "react-router-dom";
import type { User } from "@/features/auth/types/auth.types";
import { maskEmail } from "@/features/profile/utils/userProfileForm.utils";
import { getProfilePath, getRoleLabel, getWalletPath, type AppRole } from "./navbar.types";
import { Gift, LayoutDashboard, LifeBuoy, LogOut, ReceiptText, ShieldUser, User as UserIcon, Wallet } from "lucide-react";

interface NavbarAccountDropdownProps {
  user: User;
  currentRole?: AppRole;
  onNavigate: () => void;
  onLogout: () => void;
}

/** Nội dung menu thả xuống của avatar tài khoản trên Navbar. */
export function NavbarAccountDropdown({
  user,
  currentRole,
  onNavigate,
  onLogout,
}: NavbarAccountDropdownProps) {
  return (
    <div className="absolute right-0 z-50 mt-2 w-64 rounded-2xl border border-outline-variant/30 bg-surface-container-lowest py-2 shadow-[0_14px_40px_rgba(19,27,46,0.14)]">
      <div className="border-b border-outline-variant/20 px-4 py-3">
        <p className="truncate font-semibold text-on-surface">
          {user.fullName || "Người dùng"}
        </p>
        <p className="truncate text-sm text-on-surface-variant">
          {user.email ? maskEmail(user.email, true) : "Chưa cập nhật"}
        </p>
        <p className="mt-1 text-xs font-semibold text-primary">
          {getRoleLabel(currentRole)}
        </p>
      </div>
      <div className="py-2">
        <Link
          to={getProfilePath(currentRole)}
          onClick={onNavigate}
          className="flex w-full items-center gap-3 px-4 py-2 text-sm text-on-surface-variant hover:bg-surface-container-low"
        >
          {currentRole === "ADMIN" ? <ShieldUser aria-hidden="true" size={20} /> : <UserIcon aria-hidden="true" size={20} />}
          {currentRole === "ADMIN" ? "Quản lý hệ thống" : "Hồ sơ cá nhân"}
        </Link>
        {currentRole === "CUSTOMER" && (
          <>
            <Link to="/customer/dashboard" onClick={onNavigate} className="flex min-h-11 w-full items-center gap-3 px-4 py-2 text-sm text-on-surface-variant hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-primary">
              <LayoutDashboard aria-hidden="true" size={20} />
              Tổng quan của tôi
            </Link>
            <Link to="/customer/rewards" onClick={onNavigate} className="flex min-h-11 w-full items-center gap-3 px-4 py-2 text-sm text-on-surface-variant hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-primary">
              <Gift aria-hidden="true" size={20} />
              Mã giảm giá & điểm thưởng
            </Link>
            <Link
              to="/customer/bookings"
              onClick={onNavigate}
              className="flex w-full items-center gap-3 px-4 py-2 text-sm text-on-surface-variant hover:bg-surface-container-low"
            >
              <ReceiptText aria-hidden="true" size={20} />
              Đơn dịch vụ của tôi
            </Link>
            <Link
              to="/customer/support"
              onClick={onNavigate}
              className="flex w-full items-center gap-3 px-4 py-2 text-sm text-on-surface-variant hover:bg-surface-container-low"
            >
              <LifeBuoy aria-hidden="true" size={20} />
              Hỗ trợ & báo cáo
            </Link>
          </>
        )}
        {(currentRole === "CUSTOMER" || currentRole === "PROVIDER") && (
          <Link
            to={getWalletPath(currentRole)}
            onClick={onNavigate}
            className="flex w-full items-center gap-3 px-4 py-2 text-sm text-on-surface-variant hover:bg-surface-container-low"
          >
            <Wallet aria-hidden="true" size={20} />
            Ví
          </Link>
        )}
        <button
          type="button"
          onClick={onLogout}
          className="mt-1 flex w-full items-center gap-3 px-4 py-2 text-sm text-error hover:bg-error/10"
        >
          <LogOut aria-hidden="true" size={20} />
          Đăng xuất
        </button>
      </div>
    </div>
  );
}
