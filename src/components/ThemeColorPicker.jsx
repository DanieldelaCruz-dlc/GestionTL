import { useState } from 'react';
import { Palette, RotateCcw } from 'lucide-react';
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT_THEME,
  applyGlobalAccentTheme,
  loadAccentTheme,
  saveAccentTheme,
} from '../utils/themeAccent';

export default function ThemeColorPicker({ userKey = 'default' }) {
  const [theme, setTheme] = useState(() => loadAccentTheme(userKey));

  const updateTheme = (nextTheme) => {
    setTheme(nextTheme);
    applyGlobalAccentTheme(nextTheme);
    saveAccentTheme(userKey, nextTheme);
  };

  const handleSelectPreset = (preset) => {
    updateTheme({
      presetId: preset.id,
      primary: preset.primary,
      secondary: preset.secondary,
      angle: theme.angle ?? 135,
    });
  };

  const handleReset = () => {
    updateTheme({ ...DEFAULT_ACCENT_THEME });
  };

  const previewGradient = `linear-gradient(${theme.angle}deg, ${theme.primary}, ${theme.secondary})`;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        padding: '12px',
        borderRadius: '10px',
        background: 'var(--bg-elevated)',
        border: '1px solid var(--border-color)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '11.5px',
            fontWeight: 800,
            textTransform: 'uppercase',
            color: 'var(--text-secondary)',
            letterSpacing: '0.03em',
          }}
        >
          <Palette size={14} color="var(--gtl-accent, #06b6d4)" />
          <span>Colores de la página</span>
        </div>

        <button
          type="button"
          onClick={handleReset}
          style={{
            background: 'transparent',
            border: 'none',
            padding: '2px 6px',
            fontSize: '11px',
            fontWeight: 700,
            color: 'var(--text-muted)',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            borderRadius: '6px',
          }}
          title="Restablecer tema Cian original"
        >
          <RotateCcw size={11} />
          <span>Restablecer Cian</span>
        </button>
      </div>

      {/* Sección 1: Paleta rápida */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        {ACCENT_PRESETS.map((preset) => {
          const isSelected =
            theme.presetId === preset.id ||
            (theme.primary.toLowerCase() === preset.primary.toLowerCase() &&
              theme.secondary.toLowerCase() === preset.secondary.toLowerCase());
          return (
            <button
              key={preset.id}
              type="button"
              title={preset.name}
              onClick={() => handleSelectPreset(preset)}
              style={{
                width: '30px',
                height: '30px',
                borderRadius: '50%',
                background: `linear-gradient(135deg, ${preset.primary}, ${preset.secondary})`,
                border: isSelected ? '2.5px solid #FFFFFF' : '2px solid rgba(148, 163, 184, 0.35)',
                boxShadow: isSelected ? `0 0 0 2px ${preset.primary}` : 'none',
                cursor: 'pointer',
                transition: 'transform 0.12s ease',
                padding: 0,
              }}
            />
          );
        })}
      </div>

      {/* Sección 2: Degradado personalizado */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          paddingTop: '8px',
          borderTop: '1px solid var(--border-color)',
        }}
      >
        <div
          style={{
            fontSize: '11px',
            fontWeight: 700,
            color: 'var(--text-muted)',
            textTransform: 'uppercase',
            letterSpacing: '0.03em',
          }}
        >
          Degradado personalizado
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '8px',
          }}
        >
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '5px 8px',
              borderRadius: '8px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              cursor: 'pointer',
              fontSize: '11.5px',
              fontWeight: 700,
            }}
          >
            <input
              type="color"
              value={theme.primary}
              onChange={(e) =>
                updateTheme({
                  ...theme,
                  presetId: 'custom',
                  primary: e.target.value,
                })
              }
              style={{
                width: '24px',
                height: '24px',
                border: 'none',
                borderRadius: '50%',
                padding: 0,
                background: 'transparent',
                cursor: 'pointer',
              }}
            />
            <span>Color 1</span>
          </label>

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '5px 8px',
              borderRadius: '8px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              cursor: 'pointer',
              fontSize: '11.5px',
              fontWeight: 700,
            }}
          >
            <input
              type="color"
              value={theme.secondary}
              onChange={(e) =>
                updateTheme({
                  ...theme,
                  presetId: 'custom',
                  secondary: e.target.value,
                })
              }
              style={{
                width: '24px',
                height: '24px',
                border: 'none',
                borderRadius: '50%',
                padding: 0,
                background: 'transparent',
                cursor: 'pointer',
              }}
            />
            <span>Color 2</span>
          </label>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', minWidth: '52px' }}>
            Ángulo
          </span>
          <input
            type="range"
            min="0"
            max="360"
            step="5"
            value={theme.angle}
            onChange={(e) =>
              updateTheme({
                ...theme,
                angle: Number(e.target.value),
              })
            }
            style={{ flex: 1, cursor: 'pointer', accentColor: theme.primary }}
          />
          <span style={{ fontSize: '11px', fontWeight: 800, minWidth: '34px', textAlign: 'right' }}>
            {theme.angle}°
          </span>
        </div>

        <div
          style={{
            height: '28px',
            borderRadius: '8px',
            background: previewGradient,
            border: '1px solid rgba(255, 255, 255, 0.22)',
            boxShadow: `0 4px 12px var(--gtl-accent-glow, rgba(6, 182, 212, 0.25))`,
          }}
        />
      </div>
    </div>
  );
}
