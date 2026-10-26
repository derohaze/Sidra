import { useEffect, useState } from "react";

import { AnimatedThemeToggler } from "@/components/ui/animated-theme-toggler";
import { cn } from "@/lib/utils";

export function ThemeToggle({ className }: { className?: string }) {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);

  function setTheme(theme: "light" | "dark") {
    setDark(theme === "dark");
    try {
      localStorage.setItem("sidra-admin-theme", theme);
    } catch {
      // Storage can be unavailable in private browsing — the class still applies.
    }
  }

  return (
    <AnimatedThemeToggler
      theme={dark ? "dark" : "light"}
      onThemeChange={setTheme}
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      className={cn(
        "grid h-8 w-8 place-items-center rounded-lg border border-border/70 bg-card text-muted-foreground shadow-card transition-colors hover:text-foreground",
        className,
      )}
    />
  );
}
