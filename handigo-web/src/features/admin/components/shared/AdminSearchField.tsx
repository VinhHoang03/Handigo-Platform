import { Search } from 'lucide-react';

/** Ô tìm kiếm có nhãn, dùng trong khung `.application-filters`. */
export function AdminSearchField({ id, label = 'Tìm kiếm', placeholder, value, onValueChange, className = '', compact = false, name, maxLength }: {
  id: string;
  label?: string;
  placeholder: string;
  value: string;
  onValueChange: (value: string) => void;
  className?: string;
  compact?: boolean;
  name?: string;
  maxLength?: number;
}) {
  return (
    <label htmlFor={id} className={`min-w-0 ${className}`}>
      <span className={compact ? 'sr-only' : 'application-filter-label'}>{label}</span>
      <span className="relative block">
        <Search size={17} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" />
        <input id={id} name={name} maxLength={maxLength} type="search" autoComplete="off" className="application-search" placeholder={placeholder}
          value={value} onChange={event => onValueChange(event.target.value)} />
      </span>
    </label>
  );
}
