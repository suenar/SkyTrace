export const isDemo = import.meta.env?.MODE === 'demo';
export const assetUrl = (path: string) =>
  `${import.meta.env?.BASE_URL ?? '/'}${path.replace(/^\//, '')}`;
