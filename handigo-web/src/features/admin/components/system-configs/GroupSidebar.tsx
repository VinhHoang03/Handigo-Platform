import { groupOptions, type ConfigGroupKey, type ConfigItem } from "./config-definitions";
import { BookOpen } from "lucide-react";

export type SystemConfigSection = ConfigGroupKey | "all" | "knowledge";

export function GroupSidebar({
  activeGroup,
  items,
  onChange,
}: {
  activeGroup: SystemConfigSection;
  items: ConfigItem[];
  onChange: (group: SystemConfigSection) => void;
}) {
  return (
    <aside className="space-y-2 xl:sticky xl:top-28 xl:max-h-[calc(100dvh-8rem)] xl:self-start xl:overflow-y-auto">
      {groupOptions.map((group) => {
        const count =
          group.key === "all"
            ? items.length
            : items.filter((item) => item.group === group.key).length;
        return (
          <button
            key={group.key}
            type="button"
            onClick={() => onChange(group.key)}
            className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-semibold ${
              activeGroup === group.key
                ? "bg-primary text-on-primary"
                : "text-on-surface-variant hover:bg-surface-container-low"
            }`}
          >
            <span className="inline-flex min-w-0 items-center gap-2">
              <group.icon aria-hidden="true" size={20} />
              <span className="truncate">{group.label}</span>
            </span>
            <span className="tabular-nums">{count}</span>
          </button>
        );
      })}
      <button type="button" aria-pressed={activeGroup === "knowledge"} onClick={() => onChange("knowledge")}
        className={`flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-semibold ${
          activeGroup === "knowledge" ? "bg-primary text-on-primary" : "text-on-surface-variant hover:bg-surface-container-low"
        }`}>
        <BookOpen aria-hidden="true" size={20} /> Kho kiến thức AI
      </button>
    </aside>
  );
}
