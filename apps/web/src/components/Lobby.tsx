import type { RoomConfig } from '@skull-king/protocol';
import { useStore } from '../state/store.ts';
import { Chat } from './SidePanel.tsx';

const secs = (ms: number) => `${ms / 1000}s`;

function Timeout({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  options: number[];
  disabled: boolean;
  onChange: (ms: number) => void;
}) {
  return (
    <label>
      {label}
      <select value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))}>
        {[...new Set([...options, value])]
          .sort((a, b) => a - b)
          .map((o) => (
            <option key={o} value={o}>
              {secs(o)}
            </option>
          ))}
      </select>
    </label>
  );
}

export function Lobby() {
  const view = useStore((s) => s.view);
  const send = useStore((s) => s.send);
  const leave = useStore((s) => s.leave);
  if (!view) return null;
  const host = view.hostId === view.you.id;
  const set = (patch: Partial<RoomConfig>) =>
    send('setConfig', { config: { ...view.config, ...patch } });
  const t = view.config.timeouts;
  const link = `${location.origin}${location.pathname}#${view.code}`;
  const canStart = host && view.members.length >= 3;

  return (
    <main className="lobby">
      <h2>
        Room <span className="code-big">{view.code}</span>
      </h2>
      <p className="muted">
        Invite link:{' '}
        <button className="linklike" onClick={() => void navigator.clipboard?.writeText(link)}>
          copy
        </button>
      </p>
      <div className="lobby-grid">
        <section>
          <h3>Crew ({view.members.length}/8)</h3>
          <ul className="members">
            {view.members.map((m) => (
              <li key={m.id} className={m.connected ? '' : 'offline'}>
                <span>
                  {m.id === view.hostId && <span title="Host">👑 </span>}
                  {m.name}
                  {m.id === view.you.id && ' (you)'}
                  {!m.connected && ' — disconnected'}
                </span>
                <span className="row">
                  {m.ready && <span className="ready">ready</span>}
                  {host && m.id !== view.you.id && (
                    <button
                      className="btn small ghost"
                      onClick={() => send('kick', { playerId: m.id })}
                    >
                      Kick
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <div className="row">
            <button
              className="btn"
              onClick={() =>
                send('ready', { ready: !view.members.find((m) => m.id === view.you.id)?.ready })
              }
            >
              Toggle ready
            </button>
            <button className="btn ghost" onClick={leave}>
              Leave
            </button>
          </div>
        </section>
        <section>
          <h3>Settings {host ? '' : '(host only)'}</h3>
          <div className="settings">
            <Timeout
              label="Bidding time"
              value={t.bidMs}
              options={[15000, 30000, 60000, 120000]}
              disabled={!host}
              onChange={(bidMs) => set({ timeouts: { ...t, bidMs } })}
            />
            <Timeout
              label="Turn time"
              value={t.playMs}
              options={[10000, 20000, 30000, 60000]}
              disabled={!host}
              onChange={(playMs) => set({ timeouts: { ...t, playMs } })}
            />
            <p className="muted">
              Special cards (Tigress, Loot, Kraken, White Whale), pirate abilities and Rascal
              scoring are coming in a later milestone.
            </p>
          </div>
          <button className="btn primary" disabled={!canStart} onClick={() => send('start', {})}>
            {host ? 'Start game' : 'Waiting for the host…'}
          </button>
          {host && view.members.length < 3 && (
            <p className="muted">At least 3 players are needed.</p>
          )}
        </section>
      </div>
      <Chat />
    </main>
  );
}
