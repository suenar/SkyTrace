import { useEffect, useRef, useState } from 'react';
import { Check, Palette } from 'lucide-react';
import { t } from '../i18n';
import { appThemes, themeColors, type ThemeColor } from '../lib/app-theme';

export function AccentPicker({
  color,
  onChange,
}: {
  color: ThemeColor;
  onChange: (color: ThemeColor) => void;
}) {
  const [open, setOpen] = useState(false);
  const picker = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    picker.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
    const dismiss = (event: PointerEvent) => {
      if (!picker.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  return (
    <div
      className="accent-picker"
      ref={picker}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.stopPropagation();
          close();
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="icon-button accent-toggle"
        aria-label={t('主题色')}
        title={t('主题色')}
        aria-expanded={open}
        aria-controls={open ? 'accent-options' : undefined}
        onClick={() => setOpen(!open)}
      >
        <Palette size={18} />
      </button>
      {open && (
        <div id="accent-options" className="accent-options" role="group" aria-label={t('主题色')}>
          {themeColors.map(({ id, name }) => (
            <button
              key={id}
              type="button"
              aria-pressed={color === id}
              onClick={() => {
                onChange(id);
                close();
              }}
            >
              <span className="accent-swatch" style={{ background: appThemes[id].light.accent }} />
              {t(name)}
              {color === id && <Check size={15} aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
