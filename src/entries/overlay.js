import '../style.css';
import { EdgeLights } from '../visual/edge.js';
import { Client, loop } from '../core/client.js';
import { electronBus } from '../core/bus-electron.js';

// One thin strip window per screen edge. Each renders its slice of the full-frame edge glow.
const q = new URLSearchParams(location.search);
const W = +q.get('W'),
  H = +q.get('H'),
  x = +q.get('x'),
  yTop = +q.get('y'),
  h = +q.get('h');
const bus = electronBus();
const client = new Client(bus);
const edge = new EdgeLights(document.querySelector('canvas'));
edge.setStrip({ W, H, x, y: H - yTop - h });
client.ready().then(() => {
  const apply = () => {
    edge.setPaletteObj(client.palette);
    edge.setOptions(client.S.edge, client.S._eco ? 'eco' : client.S.quality);
  };
  client.on(apply);
  apply();

  let line = -2,
    told = false;
  loop(
    (dt) => {
      edge.setFeatures(client.f);
      edge.frame(dt);
      const i = client.lineIndex();
      if (i !== line) {
        if (line !== -2 && i >= 0) edge.triggerCue();
        line = i;
      }
      if (!told && edge.frames >= 3) {
        told = true;
        bus.action('edgeAlive', { frames: edge.frames });
      }
    },
    () => (client.S._eco ? 30 : 60)
  );
});
