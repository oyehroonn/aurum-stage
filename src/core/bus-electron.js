export function electronBus() {
  const A = window.aurum;
  return {
    isDesktop: true,
    platform: A.platform,
    getSettings: A.getSettings,
    getTrack: A.getTrack,
    patch: A.patch,
    action: A.action,
    onSettings: (cb) => A.on('settings', cb),
    onFeatures: (cb) => A.on('features', cb),
    onTrack: (cb) => A.on('track', cb),
    onClock: (cb) => A.on('clock', cb),
    onStatus: (cb) => A.on('engine:status', cb),
    onIdentify: (cb) => A.on('identify', cb),
    onNotice: (cb) => A.on('notice', cb),
    onEdgeStatus: (cb) => A.on('edgeStatus', cb),
  };
}
