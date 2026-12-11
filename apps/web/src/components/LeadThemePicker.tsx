import { LEAD_THEMES, setLeadTheme, useLeadTheme, type LeadTheme } from '../leadTheme.ts';

/** Chooses how the card currently winning the trick is marked. */
export function LeadThemePicker() {
  const theme = useLeadTheme();
  return (
    <select
      className="lead-theme"
      aria-label="Winning card style"
      title="How the winning card is marked"
      value={theme}
      onChange={(e) => setLeadTheme(e.target.value as LeadTheme)}
    >
      {LEAD_THEMES.map((t) => (
        <option key={t.key} value={t.key}>
          {t.name}
        </option>
      ))}
    </select>
  );
}
