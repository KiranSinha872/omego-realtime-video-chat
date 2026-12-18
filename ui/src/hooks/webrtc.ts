import { useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";

const ICE_SERVERS: RTCConfiguration = {
  // An explicit [] keeps local or private installations fully offline.
  iceServers: import.meta.env.VITE_ICE_SERVERS
    ? JSON.parse(import.meta.env.VITE_ICE_SERVERS)
    : import.meta.env.PROD && import.meta.env.VITE_API_URL?.startsWith("https://")
      ? [{ urls: "stun:stun.cloudflare.com:3478" }]
      : [],
};

export type ChatStatus = "idle" | "searching" | "connected";

export function useWebRTC(socket: Socket | null) {
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const partnerIdRef = useRef<string | null>(null);
  const mediaReadyRef = useRef<Promise<MediaStream | null>>(Promise.resolve(null));
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);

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
    mediaReadyRef.current = request.then((stream) => {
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
      pendingIceRef.current = [];
      partnerIdRef.current = null;
      setInterrupted(false);
      setRemoteStream(null);
      setPartnerNick(null);
      setStatus("idle");
    };

    const createPC = (partnerId: string): RTCPeerConnection => {
      if (pcRef.current) {
        pcRef.current.close();
        pcRef.current = null;
      }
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

      return pc;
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

    socket.on("matched", async ({ partnerId, shouldInitiate, partnerNick: nick }) => {
      clearSearchTimer();
      setPartnerNick(nick);
      setStatus("connected");
      partnerIdRef.current = partnerId;

      if (shouldInitiate) {
        const stream = await mediaReadyRef.current;
        if (!stream || partnerIdRef.current !== partnerId) return;
        const pc = createPC(partnerId);
        pc.createOffer()
          .then((offer) => pcRef.current === pc ? pc.setLocalDescription(offer) : undefined)
          .then(() => {
            if (pcRef.current === pc) {
              socket.emit("webrtc_offer", { offer: pc.localDescription, to: partnerId });
            }
          })
          .catch(console.error);
      }
    });

    socket.on("webrtc_offer", async ({ offer, from }) => {
      if (from !== partnerIdRef.current) return;
      const stream = await mediaReadyRef.current;
      if (!stream || partnerIdRef.current !== from) return;
      const pc = createPC(from);
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        if (pcRef.current !== pc) return;
        for (const candidate of pendingIceRef.current.splice(0)) {
          await pc.addIceCandidate(candidate).catch(console.error);
        }
        const answer = await pc.createAnswer();
        if (pcRef.current !== pc) return;
        await pc.setLocalDescription(answer);
        if (pcRef.current === pc) {
          socket.emit("webrtc_answer", { answer: pc.localDescription, to: from });
        }
      } catch {
        // A peer's malformed SDP must not become an unhandled rejection.
        if (pcRef.current === pc) {
          socket.emit("next");
          closeConnection();
        }
      }
    });

    socket.on("webrtc_answer", async ({ answer, from }) => {
      const pc = pcRef.current;
      if (!pc || from !== partnerIdRef.current) return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
        if (pcRef.current !== pc) return;
        for (const candidate of pendingIceRef.current.splice(0)) {
          await pc.addIceCandidate(candidate).catch(console.error);
        }
      } catch {
        if (pcRef.current === pc) {
          socket.emit("next");
          closeConnection();
        }
      }
    });

    socket.on("ice_candidate", async ({ candidate, from }) => {
      if (from !== partnerIdRef.current) return;
      if (!pcRef.current?.remoteDescription) {
        pendingIceRef.current.push(candidate);
      } else {
        await pcRef.current.addIceCandidate(candidate).catch(console.error);
      }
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
      socket.off("webrtc_offer");
      socket.off("webrtc_answer");
      socket.off("ice_candidate");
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
      pendingIceRef.current = [];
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
    interrupted,
    ready: socketConnected && !!localStream,
    findMatch,
    nextPerson,
    cancelSearch,
  };
}
