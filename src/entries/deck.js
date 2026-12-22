import '../style.css';
import '../ui/deck.css';
import { Client } from '../core/client.js';
import { electronBus } from '../core/bus-electron.js';
import { mountDeck } from '../ui/deck.js';

const bus = electronBus();
const client = new Client(bus);
client.ready().then(() => mountDeck(document.querySelector('#deck'), client, bus).render());
