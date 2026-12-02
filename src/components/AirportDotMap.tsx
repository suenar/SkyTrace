import type { Airport } from '../../shared/types';
import { useLayoutEffect, useRef } from 'react';
import { airportLandAsset, airportLandMask, airportMapProjection } from '../../shared/airport-map';
import { airportDotSpacing, forEachAirportLandDot } from '../lib/airport-map-camera';
import { fetchGzipAsset } from '../lib/environment';
import { airportName } from '../api';
import { t } from '../i18n';
import './AirportDotMap.css';

let pendingLand: Promise<Uint8Array> | undefined;
export function loadAirportLand() {
  return (pendingLand ??= fetchGzipAsset(airportLandAsset)
    .then(airportLandMask)
    .catch((error) => {
      pendingLand = undefined;
      throw error;
    }));
}

export default function AirportDotMap({
  points,
  land,
  landColor,
  size,
  scale,
  panX,
  panY,
  onSelect,
}: {
  points: (Airport & { visits: number })[];
  land: Uint8Array;
  landColor: string;
  size: { width: number; height: number };
  scale: number;
  panX: number;
  panY: number;
  onSelect: (siteId: string) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pixelRatio = Math.min(window.devicePixelRatio, 2);
  const centerX = size.width / 2 + panX;
  const centerY = size.height / 2 + panY;
  useLayoutEffect(() => {
    const element = canvas.current!;
    const context = element.getContext('2d');
    if (!context || !size.width || !size.height) return;
    context.setTransform(element.width / size.width, 0, 0, element.height / size.height, 0, 0);
    context.clearRect(0, 0, size.width, size.height);
    context.fillStyle = landColor;
    context.beginPath();
    const radius = airportDotSpacing(size) * 0.23;
    forEachAirportLandDot(land, size, scale, centerX, centerY, (x, y) => {
      context.moveTo(x + radius, y);
      context.arc(x, y, radius, 0, 2 * Math.PI);
    });
    context.fill();
  }, [land, landColor, size, scale, centerX, centerY, pixelRatio]);
  return (
    <div className="airport-footprint">
      <canvas
        ref={canvas}
        className="airport-footprint-land"
        aria-hidden="true"
        width={Math.round(size.width * pixelRatio)}
        height={Math.round(size.height * pixelRatio)}
      />
      {points.map((airport) => {
        const [projectedX, projectedY] = airportMapProjection([airport.lng, airport.lat])!;
        const x = centerX + projectedX * scale;
        const y = centerY + projectedY * scale;
        if (x < 0 || x > size.width || y < 0 || y > size.height) return null;
        const label = `${airport.code} · ${airportName(airport)} · ${airport.visits}${t(' 次起降')}`;
        return (
          <button
            key={airport.siteId}
            type="button"
            className="airport-footprint-marker"
            aria-label={label}
            title={label}
            style={{ left: x, top: y }}
            onClick={(event) => {
              event.stopPropagation();
              onSelect(airport.siteId!);
            }}
          />
        );
      })}
    </div>
  );
}
