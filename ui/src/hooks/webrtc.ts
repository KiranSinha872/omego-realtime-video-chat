import { useEffect, useRef, useState } from "react";
import { monitorCall, type CallHealth } from "./callHealth";
import type { Socket } from "socket.io-client";

const ICE_SERVERS: RTCConfiguration = {
  // An explicit [] keeps local or private installations fully offline.
  iceServers: import.meta.env.VITE_ICE_SERVERS
    ? JSON.parse(import.meta.env.VITE_ICE_SERVERS)
    : import.meta.env.PROD && import.meta.env.VITE_API_URL?.startsWith("https://")
      ? [{ urls: "stun:stun.cloudflare.com:3478" }, { urls: "stun:global.stun.twilio.com:3478" }]
      : [],
};

export type ChatStatus = "idle" | "searching" | "connected";

export function useWebRTC(socket: Socket | null) {
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const partnerIdRef = useRef<string | null>(null);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const [health, setHealth] = useState<CallHealth | null>(null);

  const clearSearchTimer = () => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = null;
  };

  const [socketConnected, setSocketConnected] = useState(socket?.connected ?? false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [partnerNick, setPartnerNick] = useState<string | null>(null);
  const [status, setStatus] = useState<ChatStatus>("idle");
  const [interrupted, setInterrupted] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  // Request camera + mic once on mount
  useEffect(() => {
    let cancelled = false;
    const request = navigator.mediaDevices?.getUserMedia({ video: true, audio: true })
      ?? Promise.reject(new Error("Camera requires localhost or HTTPS."));
    void request.then((stream) => {
      if (cancelled) {
        stream.getTracks().forEach((track) => track.stop());
        return null;
      }
      localStreamRef.current = stream;
      setLocalStream(stream);
      return stream;
    }).catch(() => {
      if (!cancelled) setMediaError("Camera or microphone is unavailable. Allow access and reload.");
      return null;
    });

    return () => {
      cancelled = true;
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      pcRef.current?.close();
      clearSearchTimer();
    };
  }, []);

  // All socket-based logic lives in one effect, re-runs only when socket changes
  useEffect(() => {
    if (!socket) return;
    setSocketConnected(socket.connected);
    const onConnect = () => setSocketConnected(true);
    socket.on("connect", onConnect);

    const closeConnection = () => {
      pcRef.current?.close();
      pcRef.current = null;
      cleanupRef.current?.();
      cleanupRef.current = null;
      setHealth(null);
      partnerIdRef.current = null;
      setInterrupted(false);
      setRemoteStream(null);
      setPartnerNick(null);
      setStatus("idle");
    };

    const createPC = (partnerId: string, initiate: boolean) => {
      partnerIdRef.current = partnerId;

      const pc = new RTCPeerConnection(ICE_SERVERS);
      pcRef.current = pc;

      localStreamRef.current?.getTracks().forEach((track) => {
        pc.addTrack(track, localStreamRef.current!);
      });

      const incoming = new MediaStream();
      pc.ontrack = (e) => {
        if (pcRef.current !== pc) return;
        // A receiver can deliver streamless tracks, or audio before video.
        for (const current of incoming.getTracks()) {
          if (current.kind === e.track.kind && current !== e.track) incoming.removeTrack(current);
        }
        incoming.addTrack(e.track);
        setRemoteStream(incoming);
      };

      pc.onicecandidate = (e) => {
        if (pcRef.current === pc && e.candidate) {
          socket.emit("ice_candidate", { candidate: e.candidate, to: partnerId });
        }
      };

      // A mobile handoff may briefly disconnect ICE. Keep the match while
      // the browser recovers, and let the user choose Next if it cannot.
      pc.onconnectionstatechange = () => {
        if (pcRef.current !== pc) return;
        setInterrupted(pc.connectionState === "disconnected" || pc.connectionState === "failed");
      };

      // Serialize SDP operations. When both browsers restart together, the
      // original answerer rolls back, while the original caller keeps its offer.
      let operations = Promise.resolve();
      const active = () => pcRef.current === pc && socket.connected;
      const enqueue = (operation: () => Promise<void>) => {
        operations = operations.then(() => active() ? operation() : undefined).catch(() => {
          if (!active()) return;
          socket.emit("next");
          closeConnection();
        });
      };
      const offer = (iceRestart: boolean) => enqueue(async () => {
        if (pc.signalingState !== "stable") return;
        const description = await pc.createOffer({ iceRestart });
        if (!active()) return;
        await pc.setLocalDescription(description);
        if (active()) socket.emit("webrtc_offer", { offer: pc.localDescription, to: partnerId });
      });

      // During an ICE restart the old remote description is still present.
      // Hold early candidates until the matching ICE generation is installed.
      let pending: RTCIceCandidateInit[] = [];
      const matches = (c: RTCIceCandidateInit) => !!pc.remoteDescription &&
        (!c.usernameFragment || pc.remoteDescription.sdp.split(/\r?\n/).includes("a=ice-ufrag:" + c.usernameFragment));
      const add = (candidate: RTCIceCandidateInit) => pc.addIceCandidate(candidate).catch(() => {});
      const describe = (description: RTCSessionDescriptionInit) => enqueue(async () => {
        if (description.type === "offer" && initiate && pc.signalingState !== "stable") return;
        if (description.type === "answer" && pc.signalingState !== "have-local-offer") return;
        await pc.setRemoteDescription(description);
        if (!active()) return;
        for (const candidate of pending) {
          if (matches(candidate)) await add(candidate);
        }
        pending = [];
        if (description.type !== "offer" || !active()) return;
        const answer = await pc.createAnswer();
        if (!active()) return;
        await pc.setLocalDescription(answer);
        if (active()) socket.emit("webrtc_answer", { answer: pc.localDescription, to: partnerId });
      });
      type Peer = { from: string };
      let deferred: ReturnType<typeof setTimeout> | undefined;
      const onOffer = (data: Peer & { offer: RTCSessionDescriptionInit }) => {
        if (data.from !== partnerId) return;
        clearTimeout(deferred);
        describe(data.offer);
      };
      const onAnswer = (data: Peer & { answer: RTCSessionDescriptionInit }) => {
        if (data.from === partnerId) describe(data.answer);
      };
      const onCandidate = (data: Peer & { candidate: RTCIceCandidateInit }) => {
        if (data.from !== partnerId) return;
        enqueue(async () => {
          if (matches(data.candidate)) await add(data.candidate);
          else if (pending.length < 64) pending.push(data.candidate);
        });
      };
      socket.on("webrtc_offer", onOffer);
      socket.on("webrtc_answer", onAnswer);
      socket.on("ice_candidate", onCandidate);
      // Avoid simultaneous rollback on a shared network outage. A peer offer
      // supersedes the answerer's scheduled restart.
      const stop = monitorCall(pc, () => {
        if (initiate) offer(true);
        else deferred = setTimeout(() => offer(true), 1500);
      }, setHealth);
      cleanupRef.current = () => {
        clearTimeout(deferred);
        stop();
        socket.off("webrtc_offer", onOffer);
        socket.off("webrtc_answer", onAnswer);
        socket.off("ice_candidate", onCandidate);
      };
      if (initiate) offer(false);
    };

    const autoSearch = () => {
      clearSearchTimer();
      searchTimerRef.current = setTimeout(() => {
        if (socket.connected && localStreamRef.current) {
          setStatus("searching");
          socket.emit("find_match");
        }
      }, 500);
    };

    socket.on("matched", ({ partnerId, shouldInitiate, partnerNick: nick }) => {
      clearSearchTimer();
      // Searching is only enabled after capture succeeds.
      if (!localStreamRef.current || pcRef.current) return;
      setPartnerNick(nick);
      setStatus("connected");
      createPC(partnerId, shouldInitiate);
    });

    socket.on("searching", () => setStatus("searching"));

    socket.on("partner_left", () => {
      closeConnection();
      autoSearch();
    });

    socket.on("user_disconnected", ({ disconnectedId }) => {
      if (disconnectedId === partnerIdRef.current) {
        closeConnection();
        autoSearch();
      }
    });

    const onDisconnect = () => {
      setSocketConnected(false);
      clearSearchTimer();
      closeConnection();
    };
    socket.on("disconnect", onDisconnect);

    return () => {
      clearSearchTimer();
      closeConnection();
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("matched");
      socket.off("searching");
      socket.off("partner_left");
      socket.off("user_disconnected");
    };
  }, [socket]);

  const findMatch = () => {
    if (socket?.connected && localStreamRef.current) {
      clearSearchTimer();
      setStatus("searching");
      socket.emit("find_match");
    }
  };

  const nextPerson = () => {
    if (socket && partnerIdRef.current) {
      socket.emit("next", { partnerId: partnerIdRef.current });
      pcRef.current?.close();
      pcRef.current = null;
      cleanupRef.current?.();
      cleanupRef.current = null;
      setHealth(null);
      partnerIdRef.current = null;
      setInterrupted(false);
      setRemoteStream(null);
      setPartnerNick(null);
      setStatus("searching");
      clearSearchTimer();
      searchTimerRef.current = setTimeout(() => {
        if (socket.connected) socket.emit("find_match");
      }, 300);
    }
  };

  const cancelSearch = () => {
    clearSearchTimer();
    if (socket) {
      socket.emit("cancel_search");
      setStatus("idle");
    }
  };

  return {
    localStream,
    remoteStream,
    partnerNick,
    status,
    mediaError,
    health,
    interrupted: interrupted || !!health?.stalled,
    ready: socketConnected && !!localStream,
    findMatch,
    nextPerson,
    cancelSearch,
  };
}
