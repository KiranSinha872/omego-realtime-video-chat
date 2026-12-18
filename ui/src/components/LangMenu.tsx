import { Check, Languages } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { LANG_NAMES } from "../lib/languages";
import { LANGS, type Lang } from "../lib/lang";

const S = {
  button: "flex items-center rounded-lg px-2 py-1.5 text-(--fg-2) transition-colors hover:bg-(--ink-5) hover:text-(--fg)",
  menu: "border-(--line) bg-(--surface) text-(--fg)",
  item: "hover:bg-(--ink-5)",
};

export function LangMenu({
  lang,
  setLang,
}: {
  lang: Lang;
  setLang: (lang: Lang) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node))
        setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Language"
        aria-expanded={open}
        className={S.button}
      >
        <Languages className="size-4" />
      </button>
      {open && (
        <ul className={`absolute right-0 top-full z-50 mt-2 min-w-36 rounded-xl border p-1 shadow-xl ${S.menu}`}>
          {LANGS.map((l) => (
            <li key={l}>
              <button
                onClick={() => {
                  setLang(l);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm ${S.item}`}
              >
                {LANG_NAMES[l]}
                {l === lang && <Check className="size-3.5" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
