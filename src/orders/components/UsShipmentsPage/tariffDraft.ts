import { type TariffRow, type TariffValue } from "./api";

/** What the owner is typing: numbers stay text until saved so "1." or "" can be on screen. */
export type Draft = string | Array<[string, string]>;

export const toDraft = (value: TariffValue): Draft =>
  Array.isArray(value) ? value.map(([limit, price]) => [String(limit), String(price)]) : String(value);

const parseNumber = (text: string): number | null => {
  const value = Number(text.trim().replace(",", "."));

  return text.trim() !== "" && Number.isFinite(value) ? value : null;
};

/** The typed value, or an error to show next to the field. */
export const parseDraft = (draft: Draft): { value?: TariffValue; error?: string } => {
  if (!Array.isArray(draft)) {
    const value = parseNumber(draft);

    return value === null || value < 0 ? { error: "a number, 0 or more" } : { value };
  }

  const rows: TariffRow[] = [];

  for (const [limit, price] of draft) {
    const a = parseNumber(limit);
    const b = parseNumber(price);

    if (a === null || b === null || a <= 0 || b < 0) {
      return { error: "every row needs a weight above 0 and a price" };
    }

    rows.push([a, b]);
  }

  if (rows.length === 0) {
    return { error: "at least one row" };
  }

  rows.sort((x, y) => x[0] - y[0]);

  return new Set(rows.map(([limit]) => limit)).size === rows.length
    ? { value: rows }
    : { error: "the same weight twice" };
};

