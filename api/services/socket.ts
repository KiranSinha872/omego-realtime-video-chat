import { Server } from "socket.io";
import type { Server as HttpServer } from "http";
import { config } from "../config";
import { addUser, getUser, removeUser } from "../utils/cache";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function initSocket(server: HttpServer) {
  let waitingQueue: string[] = [];

  // socketId → partnerSocketId (both directions)
  const partners = new Map<string, string>();
  // socketId → nick (for disconnect cleanup without requiring cache lookup)
  const socketToNick = new Map<string, string>();

  const io = new Server(server, {
    serveClient: false,
    maxHttpBufferSize: 128 * 1024,
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      // Origin validation also covers WebSocket upgrades. It is not authentication.
      callback(null, origin ? config.origins.includes(origin) : !config.production);
    },
    cors: {
      origin: config.origins,
      methods: ["GET", "POST"],
    },
  });

  io.on("connection", (socket) => {
    const auth = socket.handshake.auth;
    const { nick, did } = isRecord(auth) ? auth : {};

    if (typeof nick !== "string" || !/^[a-zA-Z0-9_-]{2,20}$/.test(nick) || typeof did !== "string" || !did || did.length > 100) {
      socket.emit("error", "Missing nick or did");
      socket.disconnect();
      return;
    }

    // Bound per-connection event traffic while allowing bursts of ICE candidates.
    let windowStart = Date.now();
    let eventCount = 0;
    socket.use((_packet, next) => {
      const now = Date.now();
      if (now - windowStart >= 10_000) {
        windowStart = now;
        eventCount = 0;
      }
      if (++eventCount > 300) {
        socket.disconnect(true);
        return;
      }
      next();
    });

    const existing = getUser(nick);
    if (existing && existing.did !== did) {
      socket.emit("nick_taken");
      socket.disconnect();
      return;
    }

    // Replace a stale connection from the same device before claiming the name.
    if (existing) io.sockets.sockets.get(existing.id)?.disconnect(true);
    addUser(nick, did, socket.id);
    socketToNick.set(socket.id, nick);
    socket.emit("welcome", { nick, did });
    if (!config.production) console.log(`[+] ${nick} connected (${socket.id})`);

    // Chat message — only to current partner
    socket.on("message", (msg: unknown) => {
      if (typeof msg !== "string" || !msg.trim() || msg.length > 4000) return;
      const partnerId = partners.get(socket.id);
      if (partnerId) {
        io.to(partnerId).emit("message", { from: nick, text: msg });
      }
    });

    socket.on("ping", () => socket.emit("pong"));

    // Matchmaking
    socket.on("find_match", () => {
      if (partners.has(socket.id) || waitingQueue.includes(socket.id)) return;

      if (waitingQueue.length > 0) {
        const partnerId = waitingQueue.shift()!;
        const partnerNick = socketToNick.get(partnerId) ?? "Stranger";

        partners.set(socket.id, partnerId);
        partners.set(partnerId, socket.id);

        socket.emit("matched", {
          partnerId,
          shouldInitiate: true,
          partnerNick,
        });
        io.to(partnerId).emit("matched", {
          partnerId: socket.id,
          shouldInitiate: false,
          partnerNick: nick,
        });
        if (!config.production) console.log(`[match] ${nick} ↔ ${partnerNick}`);
      } else {
        waitingQueue.push(socket.id);
        socket.emit("searching");
        if (!config.production) console.log(`[queue] ${nick} waiting`);
      }
    });

    socket.on("cancel_search", () => {
      waitingQueue = waitingQueue.filter((id) => id !== socket.id);
    });

    // Validate untrusted payloads before forwarding only to the current partner.
    for (const [event, field, type] of [
      ["webrtc_offer", "offer", "offer"],
      ["webrtc_answer", "answer", "answer"],
      ["ice_candidate", "candidate", "candidate"],
    ] as const) {
      socket.on(event, (payload: unknown) => {
        if (!isRecord(payload) || typeof payload.to !== "string" ||
            partners.get(socket.id) !== payload.to) return;
        const value = payload[field];
        if (!isRecord(value)) return;
        if (type === "candidate") {
          if (typeof value.candidate !== "string" || value.candidate.length > 8192 ||
              (value.sdpMid != null && (typeof value.sdpMid !== "string" || value.sdpMid.length > 256)) ||
              (value.sdpMLineIndex != null && (!Number.isInteger(value.sdpMLineIndex) || Number(value.sdpMLineIndex) < 0)) ||
              (value.usernameFragment != null && (typeof value.usernameFragment !== "string" || value.usernameFragment.length > 256))) return;
          io.to(payload.to).emit(event, { candidate: {
            candidate: value.candidate, sdpMid: value.sdpMid,
            sdpMLineIndex: value.sdpMLineIndex, usernameFragment: value.usernameFragment,
          }, from: socket.id });
        } else {
          if (value.type !== type || typeof value.sdp !== "string" || value.sdp.length > 100_000) return;
          io.to(payload.to).emit(event, { [field]: { type: value.type, sdp: value.sdp }, from: socket.id });
        }
      });
    }

    // Skip to next person
    socket.on("next", () => {
      const partnerId = partners.get(socket.id);
      if (partnerId) {
        io.to(partnerId).emit("partner_left");
        partners.delete(partnerId);
      }
      partners.delete(socket.id);
      waitingQueue = waitingQueue.filter((id) => id !== socket.id);
    });

    // Cleanup on disconnect
    socket.on("disconnect", () => {
      const partnerId = partners.get(socket.id);
      if (partnerId) {
        io.to(partnerId).emit("partner_left");
        partners.delete(partnerId);
      }
      partners.delete(socket.id);
      socketToNick.delete(socket.id);
      waitingQueue = waitingQueue.filter((id) => id !== socket.id);
      if (getUser(nick)?.id === socket.id) removeUser(nick);
      if (!config.production) console.log(`[-] ${nick} disconnected`);
    });
  });

  return io;
}
