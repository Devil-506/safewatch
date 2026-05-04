import { useState, useEffect } from "react";
import { Sun, Moon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function ThemeToggle({ collapsed = false }: { collapsed?: boolean }) {
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    if (typeof window !== "undefined") {
      return document.documentElement.classList.contains("dark") ? "dark" : "light";
    }
    return "light";
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
      localStorage.setItem("safewatch-theme", "dark");
    } else {
      root.classList.remove("dark");
      localStorage.setItem("safewatch-theme", "light");
    }
  }, [theme]);

  useEffect(() => {
    const saved = localStorage.getItem("safewatch-theme");
    if (saved === "dark") {
      setTheme("dark");
    } else if (!saved && window.matchMedia("(prefers-color-scheme: dark)").matches) {
      setTheme("dark");
    }
  }, []);

  const toggle = () => setTheme(theme === "dark" ? "light" : "dark");

  return (
    <button
      onClick={toggle}
      className={cn(
        "flex items-center gap-3 px-3 py-2 rounded-xl text-xs transition-colors",
        "text-sidebar-foreground/40 hover:text-sidebar-foreground hover:bg-sidebar-accent/30",
        collapsed && "justify-center px-0"
      )}
      title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
    >
      {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      {!collapsed && (theme === "dark" ? "Light Mode" : "Dark Mode")}
    </button>
  );
}
