import { type DragEvent } from "react";

const ORDER = "application/x-us-order";
const LINE = "application/x-us-line";

export type DragPayload =
  | { type: "order"; number: number; from: string | null }
  | { type: "line"; number: number; sku: string };

export const startOrderDrag = (event: DragEvent, number: number, from: string | null): void => {
  event.dataTransfer.setData(ORDER, JSON.stringify({ number, from }));
  event.dataTransfer.effectAllowed = "move";
};

export const startLineDrag = (event: DragEvent, number: number, sku: string): void => {
  event.stopPropagation();
  event.dataTransfer.setData(LINE, JSON.stringify({ number, sku }));
  event.dataTransfer.effectAllowed = "move";
};

export const isOurDrag = (event: DragEvent): boolean =>
  event.dataTransfer.types.includes(ORDER) || event.dataTransfer.types.includes(LINE);

export const readDrop = (event: DragEvent): DragPayload | null => {
  try {
    const order = event.dataTransfer.getData(ORDER);

    if (order) {
      return { type: "order", ...(JSON.parse(order) as { number: number; from: string | null }) };
    }

    const line = event.dataTransfer.getData(LINE);

    if (line) {
      return { type: "line", ...(JSON.parse(line) as { number: number; sku: string }) };
    }
  } catch {
    return null;
  }

  return null;
};

/** Clicks on links, buttons and form controls inside a card must not toggle the card. */
export const isControlClick = (target: EventTarget | null): boolean =>
  target instanceof Element && Boolean(target.closest("a, button, select, input, label, textarea"));
