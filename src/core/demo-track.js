// An original demo song so the lyric engine performs before any music is connected.
// (Words written for AURUM — not from any real track.)
const BPM = 124,
  SPB = 60 / BPM;
const LINES = [
  'Gold light on the skyline',
  'we move when the bass drops',
  'turn the night into velvet',
  'hold still, then let it go',
  'every heartbeat in neon',
  'louder than the silence',
  'we were born for the encore',
  'AURUM, all night long',
];
export const DEMO_TRACK = {
  id: 'demo',
  title: 'Velvet Encore',
  artist: 'AURUM Demo Session',
  album: 'Stage Lights',
  duration: LINES.length * 4 * SPB * 2,
  source: 'demo',
  lyrics: {
    synced: true,
    plain: '',
    instrumental: false,
    lines: [...LINES, ...LINES].map((text, i) => ({ t: i * 4 * SPB + 0.05, text })),
  },
};
// generated cover: dark gradient disc with gold ring — drawn locally, no network
export function demoCover() {
  const c = document.createElement('canvas');
  c.width = c.height = 600;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 600, 600);
  bg.addColorStop(0, '#1b0f2e');
  bg.addColorStop(0.55, '#3a1450');
  bg.addColorStop(1, '#ff7a3d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 600, 600);
  const sun = g.createRadialGradient(300, 330, 10, 300, 330, 190);
  sun.addColorStop(0, '#ffe7b0');
  sun.addColorStop(0.5, '#ff9f5a');
  sun.addColorStop(1, 'rgba(255,90,120,0)');
  g.fillStyle = sun;
  g.beginPath();
  g.arc(300, 330, 190, 0, 7);
  g.fill();
  g.fillStyle = 'rgba(20,8,30,0.85)';
  for (let i = 0; i < 9; i++) g.fillRect(0, 360 + i * 14 + i * i * 0.8, 600, 3 + i * 0.9);
  g.strokeStyle = '#ffd38a';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(300, 330, 230, 0, 7);
  g.stroke();
  g.fillStyle = '#fff3dc';
  g.font = 'italic 64px "Bodoni Moda", Georgia, serif';
  g.textAlign = 'center';
  g.fillText('Velvet Encore', 300, 110);
  return c.toDataURL('image/jpeg', 0.9);
}
