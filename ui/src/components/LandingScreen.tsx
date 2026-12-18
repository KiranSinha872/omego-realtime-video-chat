import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowRight, EyeOff, HelpCircle, Radio, Share2, SkipForward, UserX, Video, X } from "lucide-react";
import HowItWorksModal from "./HowItWorksModal";
import { useLang } from "../lib/LanguageContext";
import { AppFooter, navLink, TopBar } from "./Brand";

interface Props {
  onJoin: (nick: string, did: string) => void;
  nickTakenError?: boolean;
}

const STRANGERS = [
  { face: "🧑‍🎤", from: "#f472b6", to: "#7c3aed" },
  { face: "👩‍💻", from: "#38bdf8", to: "#6366f1" },
  { face: "🧔", from: "#fbbf24", to: "#ef4444" },
  { face: "👨‍🎨", from: "#34d399", to: "#0ea5e9" },
];

const gradient = "linear-gradient(135deg,#7c3aed 0%,#6d28d9 100%)";

function MatchDemo() {
  const { t } = useLang();
  const [step, setStep] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setStep((s) => s + 1), 2400);
    return () => clearInterval(id);
  }, []);

  const searching = step % 2 === 0;
  const stranger = STRANGERS[Math.floor(step / 2) % STRANGERS.length];

  return (
    <div className="relative mx-auto w-full max-w-md">
      <div className="absolute -inset-8 rounded-[40px] blur-3xl" style={{ background: "rgba(124,58,237,0.18)" }} aria-hidden />
      <div className="relative grid grid-cols-2 gap-3 rounded-3xl p-3" style={{ background: "var(--surface)", border: "1px solid var(--line)" }}>
        <div className="relative aspect-[3/4] overflow-hidden rounded-2xl" style={{ background: "linear-gradient(160deg,#1e1b4b,#4c1d95)" }}>
          <div className="absolute inset-0 flex items-center justify-center text-6xl">🙂</div>
          <span className="absolute bottom-2 left-2 rounded-full bg-black/45 px-2 py-0.5 text-[11px] font-medium text-white">{t("demoYou")}</span>
        </div>

        <div className="relative aspect-[3/4] overflow-hidden rounded-2xl" style={{ background: "var(--bg-2)" }}>
          <AnimatePresence mode="wait">
            {searching ? (
              <motion.div key="search" className="absolute inset-0 flex flex-col items-center justify-center gap-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <div className="relative flex size-16 items-center justify-center">
                  {[0, 1].map((i) => (
                    <motion.span
                      key={i}
                      className="absolute inset-0 rounded-full"
                      style={{ border: "2px solid #8b5cf6" }}
                      animate={{ scale: [1, 2.2], opacity: [0.7, 0] }}
                      transition={{ duration: 1.6, repeat: Infinity, delay: i * 0.8, ease: "easeOut" }}
                    />
                  ))}
                  <Radio className="size-6" style={{ color: "#8b5cf6" }} />
                </div>
                <p className="px-3 text-center text-xs" style={{ color: "var(--muted)" }}>{t("searchingTitle")}</p>
              </motion.div>
            ) : (
              <motion.div
                key={`match-${step}`}
                className="absolute inset-0 flex items-center justify-center text-6xl"
                style={{ background: `linear-gradient(160deg,${stranger.from},${stranger.to})` }}
                initial={{ opacity: 0, scale: 1.08 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
              >
                {stranger.face}
                <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 text-[11px] font-medium text-white">
                  <span className="size-1.5 rounded-full bg-emerald-400" />
                  {t("demoLive")}
                </span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="col-span-2 flex items-center justify-center gap-2 pt-1">
          <span
            className="flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-[#fff] transition-opacity"
            style={{ background: gradient, opacity: searching ? 0.45 : 1 }}
          >
            <SkipForward className="size-3.5" />
            {t("nextBtn")}
          </span>
        </div>
      </div>
    </div>
  );
}

function StartDialog({ onClose, onJoin, initialError }: { onClose: () => void; onJoin: Props["onJoin"]; initialError: string }) {
  const { t } = useLang();
  const [nick, setNick] = useState("");
  const [error, setError] = useState(initialError);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function handleJoin() {
    const n = nick.trim();
    if (!n) { setError(t("errorEmpty")); return; }
    if (n.length < 2) { setError(t("errorShort")); return; }
    if (n.length > 20) { setError(t("errorLong")); return; }
    if (!/^[a-zA-Z0-9_-]+$/.test(n)) { setError(t("errorChars")); return; }
    const did = localStorage.getItem("did") ?? crypto.randomUUID();
    localStorage.setItem("nick", n);
    localStorage.setItem("did", did);
    onJoin(n, did);
  }

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        className="relative w-full max-w-sm space-y-4 rounded-2xl p-6"
        style={{ background: "var(--surface)", border: "1px solid var(--line)" }}
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8 }}
      >
        <button onClick={onClose} aria-label="Close" className="absolute right-3 top-3 rounded-lg p-1.5 text-(--muted) hover:bg-(--ink-5) hover:text-(--fg)">
          <X className="size-4" />
        </button>
        <div>
          <h2 className="text-xl font-bold text-(--fg)">{t("startTitle")}</h2>
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>{t("startDesc")}</p>
        </div>
        <div>
          <input
            className="w-full rounded-xl px-4 py-3 text-(--fg) outline-none transition-colors placeholder:text-(--muted-2) focus:border-violet-500/50"
            style={{ background: "var(--bg-2)", border: "1px solid var(--line)", fontSize: 15 }}
            placeholder={t("nicknamePlaceholder")}
            value={nick}
            maxLength={20}
            autoFocus
            onChange={(e) => { setNick(e.target.value); setError(""); }}
            onKeyDown={(e) => e.key === "Enter" && handleJoin()}
          />
          <AnimatePresence>
            {error && (
              <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} className="mt-1.5 text-[13px] text-red-400">
                {error}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
        <button onClick={handleJoin} className="w-full rounded-xl py-3 font-semibold text-[#fff] transition-opacity hover:opacity-90" style={{ background: gradient, fontSize: 15 }}>
          {t("startBtn")}
        </button>
        <p className="text-center text-xs" style={{ color: "var(--muted-2)" }}>{t("cameraNote")}</p>
      </motion.div>
    </motion.div>
  );
}

export default function LandingScreen({ onJoin, nickTakenError }: Props) {
  const { t } = useLang();
  const [showStart, setShowStart] = useState(!!nickTakenError);
  const [showModal, setShowModal] = useState(false);
  const [shared, setShared] = useState(false);
  const facts = [
    { icon: UserX, text: t("fact1") },
    { icon: Video, text: t("fact2") },
    { icon: SkipForward, text: t("fact3") },
    { icon: EyeOff, text: t("fact4") },
  ];

  async function handleShare() {
    const url = window.location.origin;
    try {
      if (navigator.share) {
        await navigator.share({ title: t("title"), url });
      } else {
        await navigator.clipboard.writeText(url);
        setShared(true);
        setTimeout(() => setShared(false), 2200);
      }
    } catch {
      // user cancelled
    }
  }


  return (
    <div className="relative flex min-h-full flex-col overflow-hidden" style={{ background: "var(--bg)" }}>
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute rounded-full" style={{ width: 720, height: 720, top: "45%", left: "70%", transform: "translate(-50%,-50%)", background: "radial-gradient(circle,rgba(109,40,217,0.12) 0%,transparent 70%)" }} />
      </div>

      <TopBar>
        <button onClick={handleShare} className={navLink}>
          <Share2 size={14} />
          <span className="hidden sm:inline">{shared ? t("copied") : t("shareNav")}</span>
        </button>
        <button onClick={() => setShowModal(true)} className={navLink}>
          <HelpCircle size={14} />
          <span className="hidden sm:inline">{t("howItWorksNav")}</span>
        </button>
      </TopBar>

      <main className="relative z-10 mx-auto grid w-full grid-cols-1 [&>*]:min-w-0 max-w-6xl flex-1 items-center gap-14 px-6 py-14 lg:grid-cols-2 lg:py-20">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
          <span className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium" style={{ background: "rgba(124,58,237,0.12)", color: "#a78bfa", border: "1px solid rgba(124,58,237,0.25)" }}>
            <Video className="size-3.5" />
            {t("heroBadge")}
          </span>
          <h1 className="mt-6 font-bold tracking-tight text-(--fg)" style={{ fontSize: "clamp(2.8rem,7vw,4.2rem)", lineHeight: 1.05 }}>
            <span style={{ backgroundImage: "linear-gradient(135deg,#a78bfa 0%,#7c3aed 100%)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", backgroundClip: "text" }}>
              {t("title")}
            </span>
          </h1>
          <p className="mt-6 max-w-md text-base leading-relaxed" style={{ color: "var(--muted)" }}>
            {t("subtitleLine1")} {t("subtitleLine2")}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button
              onClick={() => setShowStart(true)}
              className="flex items-center gap-2 rounded-xl px-6 py-3 font-semibold text-[#fff] transition-transform hover:scale-[1.02]"
              style={{ background: gradient, boxShadow: "0 8px 28px rgba(109,40,217,0.3)" }}
            >
              {t("getStarted")}
              <ArrowRight className="size-4" />
            </button>
            <button
              onClick={() => setShowModal(true)}
              className="rounded-xl px-6 py-3 font-semibold text-(--fg) transition-colors hover:bg-(--ink-5)"
              style={{ border: "1px solid var(--line)" }}
            >
              {t("howItWorksNav")}
            </button>
          </div>
          <ul className="mt-10 grid max-w-md grid-cols-2 gap-3">
            {facts.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-2 text-sm" style={{ color: "var(--fg-2)" }}>
                <Icon className="size-4 shrink-0" style={{ color: "#8b5cf6" }} />
                {text}
              </li>
            ))}
          </ul>
        </motion.div>
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.15 }}>
          <MatchDemo />
        </motion.div>
      </main>

      <footer className="relative z-10 px-6 py-5 text-center text-xs" style={{ color: "var(--muted)" }}>
        <AppFooter />
      </footer>

      <AnimatePresence>
        {showStart && (
          <StartDialog
            key="start"
            onClose={() => setShowStart(false)}
            onJoin={onJoin}
            initialError={nickTakenError ? t("errorNickTaken") : ""}
          />
        )}
        {showModal && <HowItWorksModal key="hiw" onClose={() => setShowModal(false)} />}
      </AnimatePresence>
    </div>
  );
}
