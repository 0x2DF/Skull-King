import { useState } from 'react';
import { HAND_SIZE_PRESETS, type HandSizePreset } from '@skull-king/engine';
import type { BotLevel, RoomConfig } from '@skull-king/protocol';
import { useStore } from '../state/store.ts';
import { Chat } from './SidePanel.tsx';
import { SoundToggle } from './SoundToggle.tsx';

const PRESET_LABELS: Record<HandSizePreset, string> = {
  evenKeeled: 'Even Keeled (2, 4, 6, 8, 10 twice)',
  skipToTheBrawl: 'Skip to the Brawl (6–10)',
  swiftNSaltySkirmish: 'Swift-n-Salty Skirmish (5 × 5)',
  broadsideBarrage: 'Broadside Barrage (10 × 10)',
  whirlpool: 'Whirlpool (9, 7, 5, 3, 1 twice)',
  pastYourBedtime: 'Past Your Bedtime (1 card)',
};

function Toggle({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="toggle">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />{' '}
      {label}
    </label>
  );
}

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

/** Which named hand-size preset the config uses ('standard' when none is set). */
function presetOf(handSizes: number[] | undefined): HandSizePreset | 'standard' {
  if (!handSizes) return 'standard';
  const hit = (Object.keys(HAND_SIZE_PRESETS) as HandSizePreset[]).find(
    (k) => JSON.stringify(HAND_SIZE_PRESETS[k]) === JSON.stringify(handSizes),
  );
  return hit ?? 'standard';
}

export function Lobby() {
  const view = useStore((s) => s.view);
  const send = useStore((s) => s.send);
  const leave = useStore((s) => s.leave);
  const [botLevel, setBotLevel] = useState<BotLevel>('heuristic');
  if (!view) return null;
  const host = view.hostId === view.you.id;
  const set = (patch: Partial<RoomConfig>) =>
    send('setConfig', { config: { ...view.config, ...patch } });
  const t = view.config.timeouts;
  const link = `${location.origin}${location.pathname}#${view.code}`;
  const canStart = host && view.members.length >= 3;

  return (
    <main className="lobby">
      <div className="row between">
        <h2>
          Room <span className="code-big">{view.code}</span>
        </h2>
        <SoundToggle />
      </div>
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
                  {m.bot && ` (bot, ${m.bot})`}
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
                      {m.bot ? 'Remove' : 'Kick'}
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {host && (
            <div className="row">
              <label>
                Bot level
                <select value={botLevel} onChange={(e) => setBotLevel(e.target.value as BotLevel)}>
                  <option value="heuristic">Heuristic</option>
                  <option value="random">Random</option>
                </select>
              </label>
              <button
                className="btn"
                disabled={view.members.length >= 8}
                onClick={() => send('addBot', { level: botLevel })}
              >
                Add bot
              </button>
            </div>
          )}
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
            <Timeout
              label="Ability time"
              value={t.abilityMs}
              options={[10000, 20000, 30000, 60000]}
              disabled={!host}
              onChange={(abilityMs) => set({ timeouts: { ...t, abilityMs } })}
            />
            <label>
              Rounds
              <select
                value={presetOf(view.config.handSizes)}
                disabled={!host}
                onChange={(e) => {
                  const rest = { ...view.config };
                  delete rest.handSizes;
                  const k = e.target.value as HandSizePreset | 'standard';
                  send('setConfig', {
                    config:
                      k === 'standard' ? rest : { ...rest, handSizes: [...HAND_SIZE_PRESETS[k]] },
                  });
                }}
              >
                <option value="standard">Standard (10 rounds)</option>
                {(Object.keys(HAND_SIZE_PRESETS) as HandSizePreset[]).map((k) => (
                  <option key={k} value={k}>
                    {PRESET_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>
            <fieldset>
              <legend>Special cards</legend>
              {(['tigress', 'loot', 'kraken', 'whale'] as const).map((card) => (
                <Toggle
                  key={card}
                  label={card === 'whale' ? 'White Whale' : card[0]?.toUpperCase() + card.slice(1)}
                  checked={view.config.cards[card]}
                  disabled={!host}
                  onChange={(v) => set({ cards: { ...view.config.cards, [card]: v } })}
                />
              ))}
              <Toggle
                label="Pirate abilities"
                checked={view.config.pirateAbilities}
                disabled={!host}
                onChange={(pirateAbilities) => set({ pirateAbilities })}
              />
            </fieldset>
            <fieldset>
              <legend>Scoring</legend>
              <label>
                <select
                  value={view.config.scoring}
                  disabled={!host}
                  onChange={(e) => {
                    const scoring = e.target.value as RoomConfig['scoring'];
                    set(scoring === 'rascal' ? { scoring } : { scoring, cannon: false });
                  }}
                >
                  <option value="classic">Classic</option>
                  <option value="rascal">Rascal</option>
                </select>
              </label>
              <Toggle
                label="Cannonball / Grapeshot (Rascal only)"
                checked={view.config.cannon}
                disabled={!host || view.config.scoring !== 'rascal'}
                onChange={(cannon) => set({ cannon })}
              />
            </fieldset>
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
