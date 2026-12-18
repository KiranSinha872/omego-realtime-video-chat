// Only aggregate media counters reach the UI. Never export addresses or SDP.
export interface CallHealth {
  ice: RTCIceConnectionState;
  packets: number;
  frames: number | null;
  attempts: number;
  limited: boolean;
  stalled: boolean;
}

export function monitorCall(pc: RTCPeerConnection, restart: () => void,
  report: (health: CallHealth) => void) {
  const sender = pc.getSenders().find(s => s.track?.kind === "video");
  let stopped = false;
  let reading = false;
  let previous: number | undefined;
  let lastProgress = performance.now();
  let disconnectedAt: number | undefined;
  let lastRestart = -Infinity;
  let attempts = 0;
  let retries = 0;
  let stableSamples = 0;
  let limited = false;
  let good = 0;
  let bad = 0;
  let networkChanged = false;

  // Keep browser congestion control active. Add a lower ceiling only after
  // sustained congestion, and remove it slowly to avoid oscillation.
  async function adapt(congested: boolean) {
    if (!sender?.setParameters || pc.signalingState !== "stable") return;
    good = congested ? 0 : good + 1;
    bad = congested ? bad + 1 : 0;
    if (limited ? good < 5 : bad < 2) return;
    const params = sender.getParameters();
    const encoding = params.encodings?.[0];
    if (!encoding) return;
    if (!limited) {
      encoding.maxBitrate = 320000;
      encoding.maxFramerate = 15;
      encoding.scaleResolutionDownBy = 2;
    } else {
      delete encoding.maxBitrate;
      delete encoding.maxFramerate;
      encoding.scaleResolutionDownBy = 1;
    }
    await sender.setParameters(params);
    limited = !limited;
    good = bad = 0;
  }

  async function sample() {
    if (stopped || reading) return;
    reading = true;
    try {
      const stats = await pc.getStats().catch(() => null);
      if (stopped) return;
      let packets = 0;
      let frames: number | null = null;
      let congested = false;
      let outbound = false;
      stats?.forEach(s => {
        if ((s.kind ?? s.mediaType) !== "video") return;
        if (s.type === "inbound-rtp") {
          packets += s.packetsReceived ?? 0;
          if (typeof s.framesDecoded === "number") frames = (frames ?? 0) + s.framesDecoded;
        }
        if (s.type === "outbound-rtp") {
          outbound = true;
          congested ||= s.qualityLimitationReason === "bandwidth";
        }
        if (s.type === "remote-inbound-rtp") {
          congested ||= s.fractionLost > 0.08 || s.roundTripTime > 0.6;
        }
      });
      const now = performance.now();
      const ice = pc.iceConnectionState;
      const failed = ice === "failed" || pc.connectionState === "failed";
      const disconnected = ice === "disconnected" || pc.connectionState === "disconnected";
      disconnectedAt = disconnected ? disconnectedAt ?? now : undefined;
      const progress = frames ?? packets;
      const healthy = !failed && !disconnected && (ice === "connected" || ice === "completed");
      if (stats && progress > (previous ?? 0)) {
        lastProgress = now;
        if (healthy && ++stableSamples >= 3) retries = 0;
      } else {
        stableSamples = 0;
      }
      if (stats) previous = progress;
      const stalled = !!stats && now - lastProgress >= 10000;
      const lost = disconnectedAt !== undefined && now - disconnectedAt >= 4000;
      if ((failed || lost || stalled || networkChanged) && retries < 3 &&
          now - lastRestart >= 10000 * Math.max(1, retries) &&
          pc.signalingState === "stable" && pc.remoteDescription && navigator.onLine) {
        networkChanged = false;
        lastRestart = now;
        retries++;
        attempts++;
        restart();
      }
      // Browsers without writable encoding parameters retain native adaptation.
      if (healthy && outbound) await adapt(congested).catch(() => {});
      if (!stopped) report({ ice, packets, frames, attempts, limited, stalled: stalled || failed || lost });
    } finally {
      reading = false;
    }
  }

  const online = () => {
    retries = 0;
    networkChanged = true;
    void sample();
  };
  // NetworkInformation.change also fires for bandwidth estimates, so only
  // force a restart when the actual connection type changes.
  const network = (navigator as Navigator & { connection?: EventTarget & { type?: string } }).connection;
  let type = network?.type;
  const change = () => {
    if (type && network?.type && type !== network.type) online();
    type = network?.type;
  };
  window.addEventListener("online", online);
  network?.addEventListener("change", change);
  const timer = window.setInterval(sample, 2000);
  void sample();
  return () => {
    stopped = true;
    clearInterval(timer);
    window.removeEventListener("online", online);
    network?.removeEventListener("change", change);
  };
}
