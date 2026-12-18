import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { SkipForward, LogOut, Wifi, VideoOff, Users } from "lucide-react";
import type { Socket } from "socket.io-client";
import { useWebRTC } from "../hooks/webrtc";
import { useLang } from "../lib/LanguageContext";
import { TopBar } from "./Brand";

interface Props {
  socket: Socket | null;
  nick: string;
  onLeave: () => void;
}

export default function ChatScreen({ socket, nick, onLeave }: Props) {
  const { t } = useLang();
  const { localStream, remoteStream, partnerNick, status, mediaError, health, interrupted, ready, findMatch, nextPerson, cancelSearch } =
    useWebRTC(socket);

  const localRef = useRef<HTMLVideoElement>(null);
  const remoteRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (localRef.current && localStream) localRef.current.srcObject = localStream;
  }, [localStream]);

  const rendered = useRef({ frames: 0, last: 0, resets: 0 });
  const [playingId, setPlayingId] = useState<string>();
  const [blockedId, setBlockedId] = useState<string>();
  const [slowPeer, setSlowPeer] = useState<string>();
  const playing = !!remoteStream && playingId === remoteStream.id && !interrupted;
  const blocked = remoteStream && blockedId === remoteStream.id;

  function playRemote(video: HTMLVideoElement, stream: MediaStream) {
    video.play().then(() => {
      if (video.srcObject === stream) setBlockedId(undefined);
    }).catch(() => {
      if (video.srcObject === stream) setBlockedId(stream.id);
    });
  }

  useEffect(() => {
    const video = remoteRef.current;
    if (!video || !remoteStream) return;
    // A track event only means SDP was accepted. Wait for a decoded frame.
    const checkFrame = () => {
      if (video.srcObject === remoteStream && !video.paused && video.videoWidth > 0 &&
          video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        setPlayingId(remoteStream.id);
      }
    };
    video.addEventListener("playing", checkFrame);
    video.addEventListener("resize", checkFrame);
    rendered.current = { frames: 0, last: performance.now(), resets: 0 };
    let callback: number | undefined;
    const frame = () => {
      if (video.srcObject !== remoteStream) return;
      rendered.current.last = performance.now();
      rendered.current.resets = 0;
      callback = video.requestVideoFrameCallback(frame);
    };
    video.srcObject = remoteStream;
    if (typeof video.requestVideoFrameCallback === "function") callback = video.requestVideoFrameCallback(frame);
    playRemote(video, remoteStream);
    return () => {
      if (callback !== undefined) video.cancelVideoFrameCallback(callback);
      video.removeEventListener("playing", checkFrame);
      video.removeEventListener("resize", checkFrame);
      video.srcObject = null;
    };
  }, [remoteStream]);

  // After a rollback Chrome can keep decoding while the video stops painting.
  // Reattach only if new frames arrive and a visible element has stopped rendering.
  useEffect(() => {
    const video = remoteRef.current;
    if (!video || !remoteStream || !health?.frames || blocked ||
        typeof video.requestVideoFrameCallback !== "function") return;
    const state = rendered.current;
    const advancing = health.frames > state.frames;
    state.frames = health.frames;
    if (document.hidden) state.last = performance.now();
    if (!advancing || state.resets >= 2 || performance.now() - state.last < 4500) return;
    state.last = performance.now();
    state.resets++;
    video.srcObject = null;
    video.srcObject = remoteStream;
    playRemote(video, remoteStream);
  }, [remoteStream, health, blocked]);

  useEffect(() => {
    if (!partnerNick || playing) return;
    const timer = setTimeout(() => setSlowPeer(partnerNick), 12000);
    return () => {
      clearTimeout(timer);
      setSlowPeer(undefined);
    };
  }, [partnerNick, playing]);

  return (
    <div className="h-full flex flex-col" style={{ background: "var(--bg)" }}>
      <TopBar>
        <span className="hidden truncate px-2 sm:inline" style={{ color: "var(--muted)", maxWidth: 140 }}>{nick}</span>
        <button
          onClick={onLeave}
          aria-label={t("leaveBtn")}
          className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 font-medium transition-colors duration-150 hover:text-red-400"
          style={{ color: "var(--muted)" }}
        >
          <LogOut size={14} /> <span className="hidden sm:inline">{t("leaveBtn")}</span>
        </button>
      </TopBar>

      {/* ── Video area ──────────────────────────────────────── */}
      <div className="flex-1 relative overflow-hidden bg-black min-h-0">
        <video ref={remoteRef} playsInline className="w-full h-full object-cover" />

        {/* Status overlays */}
        <AnimatePresence>
          {(!playing || status !== "connected") && (
            <motion.div
              key="overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-0 flex flex-col items-center justify-center gap-5"
              style={{ background: "var(--bg-2)" }}
            >
              {/* Camera denied */}
              {mediaError && (
                <div className="flex flex-col items-center gap-3 text-center px-8">
                  <div className="w-16 h-16 rounded-2xl flex items-center justify-center" style={{ background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.2)" }}>
                    <VideoOff size={28} style={{ color: "#f87171" }} />
                  </div>
                  <p className="font-semibold text-(--fg)" style={{ fontSize: 16 }}>{t("cameraDeniedTitle")}</p>
                  <p style={{ color: "var(--muted)", fontSize: 14 }}>{mediaError}</p>
                </div>
              )}

              {/* Idle */}
              {!mediaError && status === "idle" && (
                <motion.div
                  className="flex flex-col items-center gap-5 text-center px-8"
                  initial={{ scale: 0.95, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ delay: 0.1 }}
                >
                  <div className="w-20 h-20 rounded-2xl flex items-center justify-center" style={{ background: "var(--surface)", border: "1px solid rgb(var(--ink) / 0.07)" }}>
                    <Users size={32} style={{ color: "var(--muted-2)" }} />
                  </div>
                  <div>
                    <p className="font-semibold text-(--fg)" style={{ fontSize: 16 }}>{t("readyTitle")}</p>
                    <p className="mt-1" style={{ color: "var(--muted-2)", fontSize: 14 }}>{t("readySubtitle")}</p>
                  </div>
                </motion.div>
              )}

              {/* Searching */}
              {!mediaError && status === "searching" && (
                <div className="flex flex-col items-center gap-4 text-center">
                  <motion.div
                    animate={{ scale: [1, 1.12, 1], opacity: [0.6, 1, 0.6] }}
                    transition={{ repeat: Infinity, duration: 2, ease: "easeInOut" }}
                    className="w-20 h-20 rounded-full flex items-center justify-center"
                    style={{ background: "rgba(109,40,217,0.1)", border: "1px solid rgba(109,40,217,0.3)" }}
                  >
                    <Wifi size={32} style={{ color: "#8b5cf6" }} />
                  </motion.div>
                  <div>
                    <p className="font-semibold text-(--fg)" style={{ fontSize: 16 }}>{t("searchingTitle")}</p>
                    <p className="mt-1" style={{ color: "var(--muted-2)", fontSize: 14 }}>{t("searchingSubtitle")}</p>
                  </div>
                </div>
              )}

              {/* Connecting (matched, awaiting stream) */}
              {!mediaError && status === "connected" && !playing && (
                <div className="flex flex-col items-center gap-4">
                  <motion.div
                    animate={{ rotate: 360 }}
                    transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
                    className="w-10 h-10 rounded-full"
                    style={{ border: "2px solid rgba(139,92,246,0.2)", borderTopColor: "#8b5cf6" }}
                  />
                  <p style={{ color: "var(--muted)", fontSize: 15 }}>
                    {t("connectingText")} {partnerNick ?? ""}
                  </p>
                  {blocked ? (
                    <button className="rounded-xl bg-violet-700 px-5 py-3 text-white"
                      onClick={() => remoteRef.current && playRemote(remoteRef.current, remoteStream)}>
                      {t("playVideo")}
                    </button>
                  ) : (interrupted || slowPeer === partnerNick) && (
                    <p role="status" className="px-6 text-center text-sm text-white">{t("networkHint")}</p>
                  )}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Partner badge */}
        <AnimatePresence>
          {playing && partnerNick && (
            <motion.div
              key="badge"
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              className="absolute top-4 left-4 rounded-lg px-3 py-1.5"
              style={{ background: "rgba(0,0,0,0.65)", backdropFilter: "blur(8px)", border: "1px solid rgba(255,255,255,0.08)" }}
            >
              <span className="font-medium text-white" style={{ fontSize: 14 }}>{partnerNick}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {health && (
          <details className="absolute right-3 top-4 rounded-lg bg-black/75 px-3 py-2 text-xs text-white">
            <summary className="cursor-pointer">{t("callStats")}</summary>
            <div className="mt-2 space-y-1 tabular-nums" dir="ltr">
              <div>ICE · {health.ice}</div>
              <div>{t("packets")} · {health.packets}</div>
              <div>{t("frames")} · {health.frames ?? "—"}</div>
              <div>{t("retries")} · {health.attempts}</div>
              {health.limited && <div>{t("reduced")}</div>}
            </div>
          </details>
        )}

        {/* Local PiP */}
        <motion.div
          className="absolute bottom-4 right-4 overflow-hidden rounded-xl"
          style={{ width: "clamp(120px,18vw,200px)", aspectRatio: "4/3", border: "1px solid rgba(255,255,255,0.15)", boxShadow: "0 8px 32px rgba(0,0,0,0.6)", background: "#0c0c18" }}
          initial={{ opacity: 0, scale: 0.85 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.25 }}
        >
          <video ref={localRef} autoPlay playsInline muted className="w-full h-full object-cover" />
        </motion.div>
      </div>

      {/* ── Controls ────────────────────────────────────────── */}
      <div
        className="flex items-center justify-center gap-3 py-4 px-5 shrink-0"
        style={{ background: "var(--bar)", borderTop: "1px solid rgb(var(--ink) / 0.06)", backdropFilter: "blur(12px)" }}
      >
        {status === "idle" && !mediaError && (
          <button
            onClick={findMatch}
            disabled={!ready}
            className="flex items-center gap-2 px-6 rounded-xl font-semibold text-white transition-all duration-200"
            style={{ padding: "10px 24px", background: "linear-gradient(135deg,#7c3aed 0%,#6d28d9 100%)", boxShadow: "0 4px 20px rgba(109,40,217,0.3)", fontSize: 15 }}
            onMouseEnter={e => (e.currentTarget.style.background = "linear-gradient(135deg,#8b5cf6 0%,#7c3aed 100%)")}
            onMouseLeave={e => (e.currentTarget.style.background = "linear-gradient(135deg,#7c3aed 0%,#6d28d9 100%)")}
          >
            <Users size={15} /> {t("findSomeoneBtn")}
          </button>
        )}

        {status === "searching" && (
          <button
            onClick={cancelSearch}
            className="flex items-center gap-2 rounded-xl font-medium transition-all duration-150"
            style={{ padding: "10px 24px", background: "var(--surface)", border: "1px solid rgb(var(--ink) / 0.08)", color: "var(--muted)", fontSize: 15 }}
            onMouseEnter={e => { e.currentTarget.style.color = "#f87171"; e.currentTarget.style.borderColor = "rgba(239,68,68,0.3)"; }}
            onMouseLeave={e => { e.currentTarget.style.color = "var(--muted)"; e.currentTarget.style.borderColor = "rgb(var(--ink) / 0.08)"; }}
          >
            {t("cancelBtn")}
          </button>
        )}

        {status === "connected" && (
          <button
            onClick={nextPerson}
            className="flex items-center gap-2 rounded-xl font-semibold text-white transition-all duration-200"
            style={{ padding: "10px 24px", background: "linear-gradient(135deg,#7c3aed 0%,#6d28d9 100%)", boxShadow: "0 4px 20px rgba(109,40,217,0.3)", fontSize: 15 }}
            onMouseEnter={e => (e.currentTarget.style.background = "linear-gradient(135deg,#8b5cf6 0%,#7c3aed 100%)")}
            onMouseLeave={e => (e.currentTarget.style.background = "linear-gradient(135deg,#7c3aed 0%,#6d28d9 100%)")}
          >
            <SkipForward size={15} /> {t("nextBtn")}
          </button>
        )}
      </div>
    </div>
  );
}
