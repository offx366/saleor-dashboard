import { Button } from "@saleor/macaw-ui-next";
import { Plus, Sparkles, X } from "lucide-react";
import { type ClipboardEvent, useState } from "react";

import {
  parsePurchase,
  type Purchase,
  PURCHASE_STATUS_NAMES,
  PURCHASE_STATUSES,
  type PurchaseItem,
  type PurchaseStatus,
  type Source,
  SOURCE_NAMES,
  SOURCES,
} from "./api";
import styles from "./Procurement.module.css";

const MAX_SHOTS = 4;

export const emptyPurchase = (items: PurchaseItem[] = []): Purchase => ({
  source: "ozon",
  supplierOrder: null,
  status: "ordered",
  orderedOn: new Date().toISOString().slice(0, 10),
  eta: null,
  pickupPoint: null,
  pickupCode: null,
  pickupUntil: null,
  total: null,
  currency: "BYN",
  note: null,
  items: items.length ? items : [{ name: "", sourceSku: null, qty: 1, price: null, status: null }],
});

const readFile = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

const text = (value: string): string | null => value.trim() || null;

const num = (value: string): number | null => {
  const parsed = Number(value.replace(",", "."));

  return value.trim() && Number.isFinite(parsed) ? parsed : null;
};

interface PurchaseEditorProps {
  initial: Purchase;
  busy: boolean;
  onSave: (purchase: Purchase, origin: string) => void;
  onCancel: () => void;
}

/** A supplier order: typed in, or read by Luna from the pasted page text or screenshots, then checked and saved. */
export const PurchaseEditor = ({ initial, busy, onSave, onCancel }: PurchaseEditorProps): JSX.Element => {
  const [purchase, setPurchase] = useState<Purchase>(initial);
  const [pasted, setPasted] = useState("");
  const [shots, setShots] = useState<string[]>([]);
  const [reading, setReading] = useState(false);
  const [origin, setOrigin] = useState("manual");
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof Purchase>(key: K, value: Purchase[K]): void =>
    setPurchase(current => ({ ...current, [key]: value }));
  const setLine = (index: number, patch: Partial<PurchaseItem>): void =>
    setPurchase(current => ({
      ...current,
      items: current.items.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    }));

  const addShots = async (files: File[]): Promise<void> => {
    const images = files.filter(file => file.type.startsWith("image/")).slice(0, MAX_SHOTS - shots.length);

    if (images.length) {
      const urls = await Promise.all(images.map(readFile));

      setShots(current => [...current, ...urls].slice(0, MAX_SHOTS));
    }
  };

  const onPaste = (event: ClipboardEvent): void => {
    const files = Array.from(event.clipboardData.files);

    if (files.length) {
      event.preventDefault();
      void addShots(files);
    }
  };

  const read = async (): Promise<void> => {
    setReading(true);
    setError(null);

    try {
      const parsed = await parsePurchase({ text: pasted, images: shots });

      setPurchase(current => ({
        ...parsed,
        id: current.id,
        items: parsed.items.length ? parsed.items : current.items,
      }));
      setOrigin("luna");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setReading(false);
    }
  };

  const items = purchase.items.filter(item => item.name.trim());

  return (
    <div className={styles.editor}>
      <div className={styles.row}>
        <b>{purchase.id ? `Purchase #${purchase.id}` : "New purchase"}</b>
        <span className={styles.hint}>an order you placed with a supplier</span>
        <span className={styles.spacer} />
        <button type="button" className={styles.iconButton} aria-label="Close" onClick={onCancel}>
          <X size={18} />
        </button>
      </div>

      {!purchase.id && (
        <div className={styles.paste} onPaste={onPaste}>
          <span className={styles.hint}>
            Paste the supplier&apos;s order page (Ctrl+A, Ctrl+C on the order) or its e-mail here, or paste / drop up
            to {MAX_SHOTS} screenshots. Luna fills the form below; you check it and save.
          </span>
          <textarea
            className={styles.textarea}
            aria-label="Pasted supplier order"
            placeholder="Paste text or a screenshot (Ctrl+V)…"
            value={pasted}
            onChange={event => setPasted(event.target.value)}
            onDrop={event => {
              if (event.dataTransfer.files.length) {
                event.preventDefault();
                void addShots(Array.from(event.dataTransfer.files));
              }
            }}
          />
          {shots.length > 0 && (
            <div className={styles.shots}>
              {shots.map((shot, index) => (
                <span key={index} className={styles.shot}>
                  <img src={shot} alt={`Screenshot ${index + 1}`} />
                  <button
                    type="button"
                    className={styles.iconButton}
                    aria-label={`Remove screenshot ${index + 1}`}
                    onClick={() => setShots(current => current.filter((_, i) => i !== index))}
                  >
                    <X size={14} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className={styles.row}>
            <input
              type="file"
              accept="image/*"
              multiple
              aria-label="Add screenshots"
              onChange={event => void addShots(Array.from(event.target.files ?? []))}
            />
            <span className={styles.spacer} />
            <Button
              disabled={reading || busy || (!pasted.trim() && shots.length === 0)}
              onClick={() => void read()}
              icon={<Sparkles size={16} />}
            >
              {reading ? "Luna is reading…" : "Read with Luna"}
            </Button>
          </div>
          {error && <div className={styles.error}>{error}</div>}
        </div>
      )}

      <div className={styles.fields}>
        <label className={styles.field}>
          Shop
          <select
            className={styles.select}
            value={purchase.source}
            onChange={event => set("source", event.target.value as Source)}
          >
            {SOURCES.map(source => (
              <option key={source} value={source}>
                {SOURCE_NAMES[source]}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          Supplier order number
          <input
            className={styles.input}
            value={purchase.supplierOrder ?? ""}
            onChange={event => set("supplierOrder", text(event.target.value))}
          />
        </label>
        <label className={styles.field}>
          Status
          <select
            className={styles.select}
            value={purchase.status}
            onChange={event => set("status", event.target.value as PurchaseStatus)}
          >
            {PURCHASE_STATUSES.map(status => (
              <option key={status} value={status}>
                {PURCHASE_STATUS_NAMES[status]}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          Ordered on
          <input
            type="date"
            className={styles.input}
            value={purchase.orderedOn ?? ""}
            onChange={event => set("orderedOn", text(event.target.value))}
          />
        </label>
        <label className={styles.field}>
          Expected
          <input
            type="date"
            className={styles.input}
            value={purchase.eta ?? ""}
            onChange={event => set("eta", text(event.target.value))}
          />
        </label>
        <label className={styles.field}>
          Pickup point
          <input
            className={styles.input}
            value={purchase.pickupPoint ?? ""}
            onChange={event => set("pickupPoint", text(event.target.value))}
          />
        </label>
        <label className={styles.field}>
          Pickup code
          <input
            className={styles.input}
            value={purchase.pickupCode ?? ""}
            onChange={event => set("pickupCode", text(event.target.value))}
          />
        </label>
        <label className={styles.field}>
          Collect by
          <input
            type="date"
            className={styles.input}
            value={purchase.pickupUntil ?? ""}
            onChange={event => set("pickupUntil", text(event.target.value))}
          />
        </label>
        <label className={styles.field}>
          Total
          <input
            className={styles.input}
            inputMode="decimal"
            value={purchase.total ?? ""}
            onChange={event => set("total", num(event.target.value))}
          />
        </label>
        <label className={styles.field}>
          Currency
          <select
            className={styles.select}
            value={purchase.currency}
            onChange={event => set("currency", event.target.value)}
          >
            {["BYN", "USD", "RUB"].map(currency => (
              <option key={currency}>{currency}</option>
            ))}
          </select>
        </label>
      </div>

      <table className={styles.items}>
        <thead>
          <tr>
            <th>Product as the shop names it</th>
            <th>Shop SKU</th>
            <th>Qty</th>
            <th>Price per unit</th>
            <th>Status if different</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {purchase.items.map((item, index) => (
            <tr key={item.id ?? `new-${index}`}>
              <td>
                <input
                  className={styles.input}
                  aria-label={`Product ${index + 1}`}
                  value={item.name}
                  onChange={event => setLine(index, { name: event.target.value })}
                />
                {item.allocTo?.length ? (
                  <span className={styles.hint}>for {item.allocTo.map(a => `#${a.orderNumber}`).join(", ")}</span>
                ) : null}
              </td>
              <td>
                <input
                  className={styles.input}
                  aria-label={`Shop SKU ${index + 1}`}
                  value={item.sourceSku ?? ""}
                  onChange={event => setLine(index, { sourceSku: text(event.target.value) })}
                />
              </td>
              <td>
                <input
                  className={styles.input}
                  inputMode="numeric"
                  aria-label={`Quantity ${index + 1}`}
                  value={item.qty}
                  onChange={event => setLine(index, { qty: Math.max(1, Number(event.target.value) || 1) })}
                />
              </td>
              <td>
                <input
                  className={styles.input}
                  inputMode="decimal"
                  aria-label={`Price ${index + 1}`}
                  value={item.price ?? ""}
                  onChange={event => setLine(index, { price: num(event.target.value) })}
                />
              </td>
              <td>
                <select
                  className={styles.select}
                  aria-label={`Status of product ${index + 1}`}
                  value={item.status ?? ""}
                  onChange={event =>
                    setLine(index, { status: (event.target.value || null) as PurchaseStatus | null })
                  }
                >
                  <option value="">as the order</option>
                  {PURCHASE_STATUSES.map(status => (
                    <option key={status} value={status}>
                      {PURCHASE_STATUS_NAMES[status]}
                    </option>
                  ))}
                </select>
              </td>
              <td>
                <button
                  type="button"
                  className={styles.iconButton}
                  aria-label={`Remove product ${index + 1}`}
                  onClick={() => set("items", purchase.items.filter((_, i) => i !== index))}
                >
                  <X size={16} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className={styles.row}>
        <button
          type="button"
          className={styles.linkButton}
          onClick={() => set("items", [...purchase.items, { name: "", sourceSku: null, qty: 1, price: null, status: null }])}
        >
          <Plus size={14} /> product
        </button>
        <span className={styles.spacer} />
        <span className={styles.hint}>
          After saving, products with a shop SKU we list are put on their orders at once; Luna suggests the rest.
        </span>
        <Button variant="secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button disabled={busy || items.length === 0} onClick={() => onSave({ ...purchase, items }, origin)}>
          Save purchase
        </Button>
      </div>
    </div>
  );
};
