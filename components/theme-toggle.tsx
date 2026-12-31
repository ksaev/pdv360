"use client";
import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun, Monitor } from "lucide-react";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { value: "light", label: "Clair", icon: Sun },
  { value: "dark", label: "Sombre", icon: Moon },
  { value: "system", label: "Système", icon: Monitor },
] as const;

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  // Le thème réel n'est connu qu'après hydratation.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  return (
    <div role="radiogroup" aria-label="Thème" className={cn("inline-flex rounded-lg bg-current/5 p-0.5 ring-1 ring-current/10", className)}>
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={mounted && theme === o.value}
          title={o.label}
          onClick={() => setTheme(o.value)}
          className={cn(
            "grid size-8 place-items-center rounded-md text-current/70 transition-colors hover:text-current",
            mounted && theme === o.value && "bg-current/15 text-current",
          )}
        >
          <o.icon className="size-4" />
          <span className="sr-only">{o.label}</span>
        </button>
      ))}
    </div>
  );
}
