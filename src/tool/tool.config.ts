import type { ToolConfig } from '@itsjust/core';

export const toolConfig = {
  id: 'jwt-decoder',
  name: 'Jwt Decoder',
  description: '100% client-side jwt decoder tool.',
  version: '1.0.0',
  exportFormats: ['png', 'jpeg', 'webp', 'pdf', 'json'],
  features: {
    export: true,
    autoSave: true,
    undoRedo: true,
    sidebar: true,
    statusBar: true,
    darkMode: true,
  },
  ogImage: '/og.svg',
  theme: {
    accent: '#0891b2',
    accentHover: '#0e7490',
    accentSubtle: 'rgba(8, 145, 178, 0.12)',
    brand: 'Jwt Decoder',
    icon: '🔐',
  },
  shortcuts: [
    {
      title: 'Jwt Decoder',
      shortcuts: [
        { keys: 'C', label: 'Copy decoded result' },
        { keys: 'P', label: 'Toggle pretty print' },
        { keys: 'R', label: 'Reset to sample token' },
        { keys: '?', label: 'Show keyboard shortcuts' },
      ],
    },
  ],
} satisfies ToolConfig;

export default toolConfig;
