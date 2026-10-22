// Binary assets contain Float32 positions followed by Uint32 indices, both little-endian.
export interface GlobeMeshPart {
  positions: number;
  indices: number;
  groups: { start: number; count: number; continent: string }[];
  file: string;
  sha256: string;
  bytes: number;
}
export interface GlobeAssetManifest {
  version: 1;
  sourceHashes: { countries: string; provinces: string };
  land: GlobeMeshPart;
  country: GlobeMeshPart;
  province: GlobeMeshPart;
  labels: { coordinates: [number, number]; name: string; iso?: string }[];
  sourcePolygons: number;
}

export function meshArrays(buffer: ArrayBuffer, part: GlobeMeshPart) {
  if (buffer.byteLength !== (part.positions + part.indices) * 4 || part.positions % 3)
    throw new Error('Invalid globe geometry asset');
  return {
    positions: new Float32Array(buffer, 0, part.positions),
    indices: new Uint32Array(buffer, part.positions * 4, part.indices),
  };
}
