import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { readPreference, savePreference } from './environment';

const orderKey = 'skytrace.statistics.order';
const translate = (x: number, y: number) => `translate3d(${x}px, ${y}px, 0)`;

function moved<T>(order: T[], from: number, to: number) {
  const next = [...order];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

type Drag<Card> = {
  id: number;
  card: Card;
  slot: HTMLElement;
  surface: HTMLElement;
  startX: number;
  startY: number;
  grabX: number;
  grabY: number;
  x: number;
  y: number;
  lifted: boolean;
  initialOrder: Card[];
  preview: Card[];
};

export function useStatisticsOrder<Card extends string>(
  defaultOrder: Card[],
  onMoved: (card: Card, position: number) => void,
) {
  const [order, setOrder] = useState(() => {
    const saved = readPreference(orderKey)?.split(',') ?? [];
    const valid = saved.filter((card): card is Card => defaultOrder.includes(card as Card));
    return [...new Set([...valid, ...defaultOrder])];
  });
  const grid = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag<Card>>(null);
  const frame = useRef(0);
  const focus = useRef<Card>(null);
  const previous = useRef<Map<HTMLElement, DOMRect>>(null);
  const animations = useRef(new WeakMap<HTMLElement, Animation>());

  const surfacePositions = (except?: HTMLElement) => {
    const surfaces = grid.current?.querySelectorAll<HTMLElement>('.stats-surface') ?? [];
    previous.current = new Map(
      Array.from(surfaces)
        .filter((surface) => surface !== except)
        .map((surface) => [surface, surface.getBoundingClientRect()]),
    );
  };

  const followPointer = (active: Drag<Card>) => {
    const slot = active.slot.getBoundingClientRect();
    const left = Math.max(0, Math.min(window.innerWidth - slot.width, active.x - active.grabX));
    active.surface.style.transform = translate(
      left - slot.left,
      active.y - active.grabY - slot.top,
    );
  };

  useLayoutEffect(() => {
    if (previous.current) {
      const animate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      // Take the current visual positions before a reorder, then animate to the new grid slots.
      for (const [surface, from] of previous.current) {
        animations.current.get(surface)?.cancel();
        const to = surface.getBoundingClientRect();
        if (animate && (from.left !== to.left || from.top !== to.top)) {
          const motion = surface.animate(
            [
              { transform: translate(from.left - to.left, from.top - to.top) },
              { transform: 'none' },
            ],
            { duration: 230, easing: 'cubic-bezier(.2, .75, .25, 1)' },
          );
          animations.current.set(surface, motion);
        }
      }
      previous.current = null;
    }
    if (drag.current?.lifted) followPointer(drag.current);
    if (focus.current) {
      grid.current
        ?.querySelector<HTMLButtonElement>(`[data-stat-card="${focus.current}"] .stats-handle`)
        ?.focus();
      focus.current = null;
    }
  }, [order]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const updateDrag = (active: Drag<Card>, scroll: boolean) => {
    if (!active.lifted) {
      if (Math.hypot(active.x - active.startX, active.y - active.startY) < 5) return;
      active.lifted = true;
      animations.current.get(active.surface)?.cancel();
      active.slot.dataset.dragging = '';
    }
    if (scroll) {
      const edge = 72;
      const speed =
        Math.max(0, active.y - (window.innerHeight - edge)) - Math.max(0, edge - active.y);
      if (speed)
        window.scrollBy({ top: Math.max(-20, Math.min(20, speed / 4)), behavior: 'instant' });
    }
    followPointer(active);

    // Hit-test the stationary grid slots so animated surfaces never affect sorting.
    const slots = Array.from(grid.current?.children ?? []);
    const target = slots.findIndex((slot) => {
      const { left, right, top, bottom } = slot.getBoundingClientRect();
      return (
        active.x >= left + 6 &&
        active.x <= right - 6 &&
        active.y >= top + 6 &&
        active.y <= bottom - 6
      );
    });
    const from = active.preview.indexOf(active.card);
    if (target < 0 || target === from) return;
    surfacePositions(active.surface);
    active.preview = moved(active.preview, from, target);
    setOrder(active.preview);
  };

  const start = (event: PointerEvent<HTMLDivElement>) => {
    const handle = (event.target as Element).closest('.stats-handle');
    const slot = handle?.closest<HTMLElement>('[data-stat-card]');
    const surface = handle?.closest<HTMLElement>('.stats-surface');
    if (!slot || !surface || !event.isPrimary || event.button !== 0 || drag.current) return;
    const { left, top } = surface.getBoundingClientRect();
    const { clientX: x, clientY: y, pointerId: id } = event;
    event.currentTarget.setPointerCapture(id);
    drag.current = {
      id,
      card: slot.dataset.statCard as Card,
      slot,
      surface,
      startX: x,
      startY: y,
      grabX: x - left,
      grabY: y - top,
      x,
      y,
      lifted: false,
      initialOrder: order,
      preview: order,
    };
    const tick = () => {
      if (!drag.current) return;
      updateDrag(drag.current, true);
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  };

  const track = (event: PointerEvent) => {
    const active = drag.current;
    if (active?.id !== event.pointerId) return;
    active.x = event.clientX;
    active.y = event.clientY;
  };

  const finish = (commit: boolean, event?: PointerEvent) => {
    const active = drag.current;
    if (!active || (event && event.pointerId !== active.id)) return;
    if (commit && event) {
      track(event);
      updateDrag(active, false);
    }
    drag.current = null;
    cancelAnimationFrame(frame.current);
    if (grid.current?.hasPointerCapture(active.id)) grid.current.releasePointerCapture(active.id);
    if (!active.lifted) return;

    surfacePositions();
    delete active.slot.dataset.dragging;
    active.surface.style.transform = '';
    const next = commit ? active.preview : active.initialOrder;
    setOrder([...next]);
    const position = next.indexOf(active.card);
    if (commit && position !== active.initialOrder.indexOf(active.card)) {
      savePreference(orderKey, next.join(','));
      onMoved(active.card, position);
    }
  };

  return {
    grid,
    order,
    dragHandlers: {
      onPointerDown: start,
      onPointerMove: track,
      onPointerUp: (event: PointerEvent) => finish(true, event),
      onPointerCancel: (event: PointerEvent) => finish(false, event),
      onLostPointerCapture: (event: PointerEvent) => finish(false, event),
    },
    handleKey: (card: Card, key: string) => {
      if (drag.current) {
        if (key === 'Escape') finish(false);
        return key === 'Escape';
      }
      const offset = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[key];
      if (offset === undefined) return false;
      const from = order.indexOf(card);
      const to = from + offset;
      if (to >= 0 && to < order.length) {
        surfacePositions();
        focus.current = card;
        const next = moved(order, from, to);
        setOrder(next);
        savePreference(orderKey, next.join(','));
        onMoved(card, to);
      }
      return true;
    },
  };
}
