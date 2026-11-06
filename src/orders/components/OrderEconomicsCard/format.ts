import { type EconomicsLine, type RouteOption } from "./api";

export const formatUsd = (amount: number | null | undefined): string => {
  if (amount === null || amount === undefined) {
    return "—";
  }

  return `${amount < 0 ? "-" : ""}$${Math.abs(amount).toFixed(2)}`;
};

export const formatPercent = (share: number | null | undefined): string =>
  share === null || share === undefined ? "—" : `${(share * 100).toFixed(1)}%`;

export const formatKg = (grams: number): string => `${(grams / 1000).toFixed(1)} kg`;

const SOURCE_NAMES: Record<string, string> = {
  ozon: "Ozon",
  wildberries: "WB",
  healthplanet: "HealthPlanet",
  "103by": "103.by",
  apteka103: "103.by",
  book: "book shop",
  manual: "entered by hand",
};

/** "Ozon · 24 Oct" — where the catalog cost comes from and when it was seen. */
export const describeCatalogCost = (line: EconomicsLine): string => {
  const source = line.source ? SOURCE_NAMES[line.source] ?? line.source : null;
  const seen = line.cost_observed_at
    ? new Date(line.cost_observed_at).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
      })
    : null;

  return [source, seen].filter(Boolean).join(" · ");
};

/** "with #826, #829 and 25 more · 14.2 kg box", or "alone in this box". */
export const describeBox = (option: RouteOption, orderNumber: number, shown = 3): string => {
  const others = option.members.filter(member => member.number !== orderNumber);

  if (others.length === 0) {
    return `alone in this box · ${formatKg(option.box_grams)}`;
  }

  const listed = others
    .slice(0, shown)
    .map(member => `#${member.number}`)
    .join(", ");
  const more = others.length > shown ? ` and ${others.length - shown} more` : "";

  return `with ${listed}${more} · ${formatKg(option.box_grams)} box`;
};

/** Amount typed into a price box -> USD, or null when empty or not a number. */
/** An amount typed in a currency, in US dollars; `perUsd` is how many units of it make a dollar. */
export const toUsd = (amount: string, perUsd: number): number | null => {
  const value = Number(amount.replace(",", "."));

  if (!amount.trim() || !Number.isFinite(value) || value < 0) {
    return null;
  }

  return perUsd > 0 ? value / perUsd : null;
};
