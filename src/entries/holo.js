import '../style.css';
import { Client, loop } from '../core/client.js';
import { electronBus } from '../core/bus-electron.js';
import { mountHolo } from '../holo/host.js';

const bus = electronBus();
const client = new Client(bus);
const q = new URLSearchParams(location.search);
const id = q.get('id');
client.ready().then(() => {
  const cfg = client.S.holos.find((h) => h.id === id) || {
    id,
    type: q.get('type') || 'halo',
    layer: 'desktop',
  };
  const el = mountHolo(document.querySelector('#holo'), client, cfg, {
    isDesktop: true,
    patch: bus.patch,
    remove: (hid) => bus.action('removeHolo', hid),
    update: (hid, p) => bus.action('updateHolo', { id: hid, patch: p }),
    resize: (w, h) => bus.action('resizeSelf', { w, h }),
    fill: () => bus.action('fillSelf'),
    centerNorm: () => {
      const sc = window.screen;
      const cx = window.screenX + innerWidth / 2 - (sc.availLeft || 0),
        cy = window.screenY + innerHeight / 2 - (sc.availTop || 0);
      return [(cx / sc.availWidth) * 2 - 1, (cy / sc.availHeight) * 2 - 1];
    },
  });
  loop(
    (dt, t) => {
      client.step(dt);
      el.frame(dt, t);
    },
    () => (client.S._eco ? 30 : client.S.fps)
  );
});
