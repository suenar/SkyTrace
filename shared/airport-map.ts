import { geoNaturalEarth1 } from 'd3-geo';

export const airportMapWidth = 126;
export const airportMapHeight = 66;
export const airportMapProjection = geoNaturalEarth1()
  .scale(22.5)
  .translate([0, 0])
  .precision(0.01);
export const airportLandAsset = 'geo/airport-land.bin.gz';
export const airportLandWidth = 8192;
export const airportLandHeight = 4096;
export const airportLandHeaderBytes = 32;

export function airportLandMask(buffer: ArrayBuffer) {
  if (buffer.byteLength !== airportLandHeaderBytes + (airportLandWidth * airportLandHeight) / 8)
    throw new Error('Invalid airport land mask');
  return new Uint8Array(buffer, airportLandHeaderBytes);
}

export function airportLandContains(mask: Uint8Array, x: number, y: number) {
  const column = Math.floor((x / airportMapWidth + 0.5) * airportLandWidth);
  const row = Math.floor((y / airportMapHeight + 0.5) * airportLandHeight);
  if (column < 0 || column >= airportLandWidth || row < 0 || row >= airportLandHeight) return false;
  const index = row * airportLandWidth + column;
  return (mask[index >> 3] & (1 << (index & 7))) !== 0;
}
