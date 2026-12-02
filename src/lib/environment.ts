export const isDemo = import.meta.env?.MODE === 'demo';
const embeddedAsset = (path: string) => {
  if (!isDemo) return;
  const data = document.getElementById(`asset-${path.split('?')[0]}`)?.textContent;
  if (!data) return;
  const bytes = new Uint8Array(
    (data.length / 4) * 3 - (data.endsWith('==') ? 2 : Number(data.endsWith('='))),
  );
  const chunkSize = 32768;
  // Decode in chunks so large map assets never create a second full-sized binary string.
  for (let i = 0; i < data.length; i += chunkSize) {
    const chunk = atob(data.slice(i, i + chunkSize));
    const offset = (i / 4) * 3;
    for (let j = 0; j < chunk.length; j++) bytes[offset + j] = chunk.charCodeAt(j);
  }
  return bytes;
};

const publicAssetUrl = (path: string) => `${import.meta.env?.BASE_URL ?? '/'}${path}`;
export async function fetchAsset(path: string, init?: RequestInit) {
  const data = embeddedAsset(path);
  return data ? new Response(data) : fetch(publicAssetUrl(path), init);
}

export async function fetchGzipAsset(path: string) {
  const response = await fetchAsset(path);
  if (!response.ok || !response.body) throw new Error('地图基础数据加载失败');
  // Vite may send Content-Encoding; other hosts and the offline demo may send the raw gzip bytes.
  return response.headers.get('Content-Encoding')?.includes('gzip')
    ? response.arrayBuffer()
    : new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

let offlineImageUrl: string | undefined;
export function offlineGlobeImageUrl() {
  if (offlineImageUrl) return offlineImageUrl;
  const path = 'geo/earth-blue-marble.png';
  const data = embeddedAsset(path);
  return (offlineImageUrl = data
    ? URL.createObjectURL(new Blob([data], { type: 'image/png' }))
    : publicAssetUrl(path));
}

export function readPreference(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function savePreference(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Some browsers block storage for local files; the controls still apply for this session.
  }
}
