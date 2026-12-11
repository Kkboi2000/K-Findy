import { SPOT_COUNTS, type SpotCount } from '../game/playlist';

/** Circle colours a player can pick in Team mode (the database accepts exactly these). */
export const CIRCLE_COLORS = ['#ff4d6d', '#ff9f1c', '#ffd23f', '#3ddc97', '#2ec4f1', '#4d7cff', '#9d6bff', '#ff6bd6'];

const COLOR_NAMES: Record<string, string> = {
  '#ff4d6d': 'Red', '#ff9f1c': 'Orange', '#ffd23f': 'Yellow', '#3ddc97': 'Green',
  '#2ec4f1': 'Sky blue', '#4d7cff': 'Blue', '#9d6bff': 'Purple', '#ff6bd6': 'Pink',
};
export const colorName = (c: string) => COLOR_NAMES[c] ?? c;

export function SpotPicker({ value, onChange, disabled, id = 'spots' }: { value: SpotCount; onChange: (n: SpotCount) => void; disabled?: boolean; id?: string }) {
  return (
    <div className="picker">
      <span className="picker-label" id={`${id}-label`}>Differences per picture</span>
      <div className="spots" role="radiogroup" aria-labelledby={`${id}-label`}>
        {SPOT_COUNTS.map((n) => (
          <button key={n} role="radio" aria-checked={value === n} className={value === n ? 'on' : ''} disabled={disabled} onClick={() => onChange(n)}>
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Circle colour swatches. Colours someone else in the room has are shown but can't be picked. */
export function ColorPicker({ value, onChange, taken = [], disabled, id = 'color' }: { value: string; onChange: (c: string) => void; taken?: string[]; disabled?: boolean; id?: string }) {
  return (
    <div className="picker">
      <span className="picker-label" id={`${id}-label`}>Your circle colour</span>
      <div className="swatches" role="radiogroup" aria-labelledby={`${id}-label`}>
        {CIRCLE_COLORS.map((c) => {
          const used = taken.includes(c);
          return (
            <button
              key={c}
              role="radio"
              aria-checked={value === c}
              aria-label={used ? `${colorName(c)} (taken)` : colorName(c)}
              className={`${value === c ? 'on' : ''}${used ? ' taken' : ''}`}
              style={{ ['--swatch' as string]: c }}
              disabled={disabled || used}
              onClick={() => onChange(c)}
            />
          );
        })}
      </div>
    </div>
  );
}
