// Dev helper: join a room with N throwaway websocket players that bid at random and play the
// first legal card. Handy for trying the web client alone.
//   node apps/server/scripts/fill-bots.ts ROOMCODE [count=2] [host=localhost:3000]
import { WebSocket } from 'ws';
import { asked, createBot } from '@skull-king/bots';
import { TRICK_HOLD_MS, type RoomView, type ServerMessage } from '@skull-king/protocol';

const [code, countArg = '2', host = 'localhost:3000'] = process.argv.slice(2);
if (!code) throw new Error('usage: fill-bots.ts ROOMCODE [count] [host]');

async function bot(i: number): Promise<void> {
  const res = await fetch(`http://${host}/api/session`, { method: 'POST' });
  const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0] as string;
  const ws = new WebSocket(`ws://${host}/ws`, { headers: { cookie } });
  let view: RoomView | null = null;
  const send = (type: string, payload: object) => ws.send(JSON.stringify({ v: 1, type, payload }));
  const act = () => {
    const g = view?.game;
    const seat = view?.you.seat;
    if (!g || seat == null) return;
    // A trick just finished: the server takes no card until the table is clear.
    const held = g.tricks.at(-2)?.done && !g.tricks.at(-1)?.plays.length;
    const delay = 400 + Math.random() * 800 + (held ? TRICK_HOLD_MS : 0);
    if (g.phase.t === 'bidding' && !g.hasBid[seat]) {
      const n = Math.floor(Math.random() * ((g.handCounts[seat] ?? 0) + 1));
      setTimeout(() => send('bid', { n }), delay);
    } else if (g.phase.t === 'playing' && g.phase.turn === seat && g.legal.length) {
      const card = g.legal[Math.floor(Math.random() * g.legal.length)];
      setTimeout(() => send('play', { card }), delay);
    } else {
      // What a Cursed Seas card asks is answered as simply as everything else here.
      const move = asked(g) && createBot('random').move(g, Math.random);
      if (move?.t === 'choose') setTimeout(() => send('choose', { payload: move.payload }), delay);
    }
  };
  ws.on('open', () => send('joinRoom', { code, name: `Bot ${i + 1}` }));
  ws.on('message', (d) => {
    const m = JSON.parse(d.toString()) as ServerMessage;
    if (m.type === 'snapshot') {
      view = m.payload.view;
      act();
    } else if (m.type === 'event') {
      send('resync', {}); // the simplest way to stay in sync: always ask for the fresh view
    } else if (m.type === 'error') console.log(`bot ${i + 1}: ${m.payload.message}`);
  });
  ws.on('close', () => console.log(`bot ${i + 1} disconnected`));
}

for (let i = 0; i < Number(countArg); i++) await bot(i);
console.log(`${countArg} bots joined ${code}`);
