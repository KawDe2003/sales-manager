import React from 'react';

const baseProps = (size = 18, color = 'currentColor', style = {}) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: color,
  strokeWidth: 1.9,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  style: { display: 'block', flexShrink: 0, ...style },
  'aria-hidden': true
});

export function SearchGlassIcon({ size = 18, color = 'currentColor', style }) {
  return (
    <svg {...baseProps(size, color, style)}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.2 4.2" />
      <path d="M8.5 11a2.5 2.5 0 0 1 2.5-2.5" opacity="0.55" />
    </svg>
  );
}

export function PaletteTuneIcon({ size = 18, color = 'currentColor', style }) {
  return (
    <svg {...baseProps(size, color, style)}>
      <line x1="4" y1="7" x2="20" y2="7" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="17" x2="20" y2="17" />
      <circle cx="9" cy="7" r="2.2" fill="var(--surface, #111113)" />
      <circle cx="15" cy="12" r="2.2" fill="var(--surface, #111113)" />
      <circle cx="10.5" cy="17" r="2.2" fill="var(--surface, #111113)" />
    </svg>
  );
}

export function SyncCheckIcon({ size = 16, color = 'currentColor', style }) {
  return (
    <svg {...baseProps(size, color, style)}>
      <path d="M4.5 12a7.5 7.5 0 0 1 13.1-5" />
      <path d="M19.5 12a7.5 7.5 0 0 1-13.1 5" />
      <path d="M9 12.2l2 2 4-4.2" />
    </svg>
  );
}

export function ThemeSunIcon({ size = 18, color = 'currentColor', style }) {
  return (
    <svg {...baseProps(size, color, style)}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

export function ThemeMoonIcon({ size = 18, color = 'currentColor', style }) {
  return (
    <svg {...baseProps(size, color, style)}>
      <path d="M20 14.5A8 8 0 1 1 9.5 4a6.2 6.2 0 0 0 10.5 10.5z" />
    </svg>
  );
}

export function NotifyBellIcon({ size = 18, color = 'currentColor', style }) {
  return (
    <svg {...baseProps(size, color, style)}>
      <path d="M18 16.5H6l1.3-2.2V10a4.7 4.7 0 1 1 9.4 0v4.3L18 16.5z" />
      <path d="M10.2 19.2a2 2 0 0 0 3.6 0" />
    </svg>
  );
}

export function SettingsGearIcon({ size = 18, color = 'currentColor', style }) {
  return (
    <svg {...baseProps(size, color, style)}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3.5l1.3 1.9 2.3-.3.7 2.2 2.1 1-.3 2.3 1.4 1.8-1.4 1.8.3 2.3-2.1 1-.7 2.2-2.3-.3L12 20.5l-1.3-1.9-2.3.3-.7-2.2-2.1-1 .3-2.3L4.5 12l1.4-1.8-.3-2.3 2.1-1 .7-2.2 2.3.3L12 3.5z" />
    </svg>
  );
}
