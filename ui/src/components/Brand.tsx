import type { ReactNode } from "react";
import { useLang } from "../lib/LanguageContext";
import { LangMenu } from "./LangMenu";

export const navLink =
  "flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-(--fg-2) transition-colors hover:bg-(--ink-5) hover:text-(--fg)";

export function TopBar({ children }: { children?: ReactNode }) {
  const { lang, setLang } = useLang();
  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-(--line) bg-(--bar) px-4 text-sm backdrop-blur-md">
      <a href="/" className="flex min-w-0 items-center gap-2">
        <img src="/favicon.svg" alt="" className="size-7 shrink-0" />
        <span className="truncate font-bold tracking-tight text-(--fg)">OmeGo</span>
      </a>
      <nav className="flex shrink-0 items-center">
        {children}
        <LangMenu lang={lang} setLang={setLang} />
      </nav>
    </header>
  );
}

export function AppFooter() {
  return <p>OmeGo · Peer-to-peer video chat</p>;
}
