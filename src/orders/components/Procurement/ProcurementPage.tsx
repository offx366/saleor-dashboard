import { TopNav } from "@dashboard/components/AppLayout/TopNav";
import { Button, Skeleton } from "@saleor/macaw-ui-next";
import { Check, Pencil, Plus, RefreshCw, ShoppingCart, Sparkles, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  allocItem,
  deletePurchase,
  fetchBoard,
  LINE_STATUS_NAMES,
  LINE_STATUSES,
  type LineStatus,
  markLine,
  type ProcBoard,
  type ProcLine,
  type ProcOrder,
  type Purchase,
  PURCHASE_STATUS_NAMES,
  PURCHASE_STATUSES,
  type PurchaseStatus,
  type QueueItem,
  runMatch,
  savePurchase,
  setItem,
  type Source,
  SOURCE_NAMES,
  updatePurchase,
  type View,
} from "./api";
import { type Act, OrderBlock, toneClass } from "./Lines";
import styles from "./Procurement.module.css";
import { emptyPurchase, PurchaseEditor } from "./PurchaseEditor";

const BOARD: View = { view: "board" };

type Tab = "orders" | "buy" | "pickup" | "match" | "purchases";

const daysLeft = (iso: string | null): number | null =>
  iso ? Math.ceil((new Date(`${iso}T23:59:59`).getTime() - Date.now()) / 86_400_000) : null;

const matches = (query: string, ...texts: Array<string | number | null | undefined>): boolean => {
  const needle = query.trim().toLowerCase();

  return !needle || texts.some(text => String(text ?? "").toLowerCase().includes(needle));
};

/* ---------- To buy */

interface BuyTabProps {
  lines: ProcLine[];
  busy: boolean;
  act: Act;
  onPurchase: (source: Source, lines: ProcLine[]) => void;
}

const BuyTab = ({ lines, busy, act, onPurchase }: BuyTabProps): JSX.Element => {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const groups = useMemo(() => {
    const out = new Map<string, ProcLine[]>();

    lines.forEach(line => out.set(line.source ?? "other", [...(out.get(line.source ?? "other") ?? []), line]));

    return Array.from(out.entries());
  }, [lines]);
  const key = (line: ProcLine): string => `${line.orderNumber}:${line.sku}`;

  if (lines.length === 0) {
    return <div className={styles.empty}>Nothing to buy: every line is ordered or in hand.</div>;
  }

  return (
    <>
      {groups.map(([source, group]) => {
        const chosen = group.filter(line => picked.has(key(line)));

        return (
          <section key={source} className={styles.group}>
            <div className={styles.row}>
              <h3 className={styles.groupTitle}>
                {SOURCE_NAMES[source as Source] ?? source} · {group.length} line(s)
              </h3>
              <span className={styles.spacer} />
              <Button
                size="small"
                variant="secondary"
                disabled={busy || chosen.length === 0}
                onClick={() => onPurchase(source as Source, chosen)}
                icon={<Plus size={14} />}
              >
                Purchase from {chosen.length || "selected"}
              </Button>
            </div>
            {group.map(line => (
              <div key={key(line)} className={styles.line}>
                {line.image ? <img className={styles.image} src={line.image} alt="" /> : <span className={styles.image} />}
                <div className={styles.lineMain}>
                  <label className={styles.row}>
                    <input
                      type="checkbox"
                      checked={picked.has(key(line))}
                      onChange={event =>
                        setPicked(current => {
                          const next = new Set(current);

                          if (event.target.checked) {
                            next.add(key(line));
                          } else {
                            next.delete(key(line));
                          }

                          return next;
                        })
                      }
                    />
                    <span className={styles.lineName}>
                      {line.name} <b>× {Math.max(1, line.qty - line.covered)}</b>
                    </span>
                  </label>
                  <div className={styles.row}>
                    <span className={styles.hint}>
                      for #{line.orderNumber}
                      {line.sourceSku ? ` · SKU ${line.sourceSku}` : ""}
                    </span>
                    {line.buyUrl && (
                      <a className={styles.linkButton} href={line.buyUrl} target="_blank" rel="noreferrer">
                        <ShoppingCart size={14} /> open in shop
                      </a>
                    )}
                    {line.status === "problem" && <span className={`${styles.pill} ${toneClass("problem")}`}>problem</span>}
                    {line.note && <span className={styles.hint}>“{line.note}”</span>}
                  </div>
                </div>
                <div className={styles.lineSide}>
                  <Button
                    size="small"
                    variant="secondary"
                    disabled={busy}
                    onClick={() =>
                      void act(
                        () => markLine(BOARD, { orderNumber: line.orderNumber, sku: line.sku, status: "ordered" }),
                        `#${line.orderNumber}: marked ordered`,
                      )
                    }
                  >
                    Mark ordered
                  </Button>
                </div>
              </div>
            ))}
          </section>
        );
      })}
    </>
  );
};

/* ---------- At the pickup point */

const PickupTab = ({ purchases, busy, act }: { purchases: Purchase[]; busy: boolean; act: Act }): JSX.Element => {
  if (purchases.length === 0) {
    return <div className={styles.empty}>Nothing is waiting at a pickup point.</div>;
  }

  return (
    <>
      {purchases.map(purchase => {
        const left = daysLeft(purchase.pickupUntil);

        return (
          <div key={purchase.id} className={styles.card}>
            <div className={styles.cardHead}>
              <b>
                {SOURCE_NAMES[purchase.source]} {purchase.supplierOrder ?? ""}
              </b>
              {purchase.pickupCode && <span className={styles.code}>{purchase.pickupCode}</span>}
              {left !== null && (
                <span className={left <= 2 ? styles.warn : styles.hint}>
                  collect by {purchase.pickupUntil} ({left <= 0 ? "today" : `${left} day(s)`})
                </span>
              )}
              <span className={styles.spacer} />
              <Button
                size="small"
                disabled={busy}
                onClick={() =>
                  void act(
                    () => updatePurchase(BOARD, { ...purchase, status: "received" }),
                    `${purchase.supplierOrder ?? "Purchase"} picked up`,
                  )
                }
                icon={<Check size={14} />}
              >
                Picked up
              </Button>
            </div>
            {purchase.pickupPoint && <div className={styles.hint}>{purchase.pickupPoint}</div>}
            <div className={styles.chips}>
              {purchase.items.map(item => (
                <span key={item.id} className={styles.chip}>
                  {item.name} × {item.qty}
                  {item.allocs?.length
                    ? ` → ${item.allocs.map(a => `#${a.orderNumber}${a.confirmed ? "" : "?"}`).join(", ")}`
                    : " · not matched"}
                </span>
              ))}
            </div>
          </div>
        );
      })}
    </>
  );
};

/* ---------- Matching queue */

interface MatchTabProps {
  queue: QueueItem[];
  lines: ProcLine[];
  busy: boolean;
  act: Act;
}

const QueueCard = ({ item, lines, busy, act }: { item: QueueItem } & Omit<MatchTabProps, "queue">): JSX.Element => {
  const [search, setSearch] = useState("");
  const found = search.trim()
    ? lines.filter(line => matches(search, line.name, line.orderNumber, line.sku)).slice(0, 8)
    : [];
  const put = (orderNumber: number, sku: string, qty: number, action: "add" | "confirm" | "remove") =>
    void act(
      () => allocItem(BOARD, { itemId: item.id, orderNumber, sku, qty, action }),
      action === "remove" ? "Suggestion dismissed" : `Put on #${orderNumber}`,
    );

  return (
    <div className={styles.card}>
      <div className={styles.cardHead}>
        {item.image && <img className={styles.image} src={item.image} alt="" />}
        <div className={styles.lineMain}>
          <span className={styles.lineName}>{item.name}</span>
          <span className={styles.hint}>
            {SOURCE_NAMES[item.source]} {item.supplierOrder ?? ""} · {item.left} of {item.qty} not on an order
            {item.price !== null ? ` · ${item.price} ${item.currency}` : ""}
            {item.sourceSku ? ` · SKU ${item.sourceSku}` : ""}
          </span>
        </div>
        <span className={styles.spacer} />
        <Button
          size="small"
          variant="secondary"
          disabled={busy}
          onClick={() => void act(() => setItem(BOARD, { id: item.id, ignored: true }), "Marked: not for a customer")}
        >
          Not for a customer
        </Button>
      </div>
      {item.suggestions.length > 0 ? (
        <div className={styles.lines}>
          {item.suggestions.map(s => (
            <div key={`${s.orderNumber}:${s.sku}`} className={styles.line}>
              {s.image ? <img className={styles.image} src={s.image} alt="" /> : <span className={styles.image} />}
              <div className={styles.lineMain}>
                <span className={styles.lineName}>
                  #{s.orderNumber} · {s.name}
                </span>
                <span className={styles.hint}>
                  {s.pending ? "Luna suggests" : s.how === "similar" ? "similar name" : s.how}
                  {s.confidence !== null ? ` · ${Math.round(s.confidence * 100)}%` : ""}
                  {s.missing !== null ? ` · needs ${s.missing}` : ""}
                  {s.reason ? ` · ${s.reason}` : ""}
                </span>
              </div>
              <div className={styles.lineSide}>
                {s.pending ? (
                  <div className={styles.row}>
                    <Button size="small" disabled={busy} onClick={() => put(s.orderNumber, s.sku, s.qty, "confirm")}>
                      Confirm
                    </Button>
                    <button
                      type="button"
                      className={styles.iconButton}
                      aria-label="Dismiss this suggestion"
                      disabled={busy}
                      onClick={() => put(s.orderNumber, s.sku, s.qty, "remove")}
                    >
                      <X size={16} />
                    </button>
                  </div>
                ) : (
                  <Button
                    size="small"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => put(s.orderNumber, s.sku, Math.max(1, Math.min(item.left, s.missing ?? item.left)), "add")}
                  >
                    Put here ({Math.max(1, Math.min(item.left, s.missing ?? item.left))})
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <span className={styles.hint}>No suggestion: find the order line below.</span>
      )}
      <input
        className={`${styles.input} ${styles.search}`}
        placeholder="Find an order line: name or order number"
        aria-label={`Find an order line for ${item.name}`}
        value={search}
        onChange={event => setSearch(event.target.value)}
      />
      {found.map(line => (
        <div key={`${line.orderNumber}:${line.sku}`} className={styles.row}>
          <span>
            #{line.orderNumber} · {line.name} × {line.qty}
          </span>
          <span className={`${styles.pill} ${toneClass(line.status)}`}>{LINE_STATUS_NAMES[line.status]}</span>
          <Button
            size="small"
            variant="secondary"
            disabled={busy}
            onClick={() => put(line.orderNumber, line.sku, Math.max(1, Math.min(item.left, line.qty)), "add")}
          >
            Put here
          </Button>
        </div>
      ))}
    </div>
  );
};

const MatchTab = ({ queue, lines, busy, act }: MatchTabProps): JSX.Element =>
  queue.length === 0 ? (
    <div className={styles.empty}>Every purchased product is on an order.</div>
  ) : (
    <>
      {queue.map(item => (
        <QueueCard key={item.id} item={item} lines={lines} busy={busy} act={act} />
      ))}
    </>
  );

/* ---------- Purchases */

interface PurchasesTabProps {
  purchases: Purchase[];
  busy: boolean;
  act: Act;
  onEdit: (purchase: Purchase) => void;
}

const PurchaseCard = ({ purchase, busy, act, onEdit }: { purchase: Purchase } & Omit<PurchasesTabProps, "purchases">) => {
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <div className={styles.card}>
      <div className={styles.cardHead}>
        <b>
          {SOURCE_NAMES[purchase.source]} {purchase.supplierOrder ?? `#${purchase.id}`}
        </b>
        <select
          className={styles.select}
          aria-label="Status of the purchase"
          value={purchase.status}
          disabled={busy}
          onChange={event =>
            void act(
              () => updatePurchase(BOARD, { ...purchase, status: event.target.value as PurchaseStatus }),
              "Purchase updated",
            )
          }
        >
          {PURCHASE_STATUSES.map(status => (
            <option key={status} value={status}>
              {PURCHASE_STATUS_NAMES[status]}
            </option>
          ))}
        </select>
        <span className={styles.hint}>
          {purchase.orderedOn ? `ordered ${purchase.orderedOn}` : ""}
          {purchase.eta ? ` · expected ${purchase.eta}` : ""}
          {purchase.total !== null ? ` · ${purchase.total} ${purchase.currency}` : ""}
          {purchase.origin === "luna" ? " · read by Luna" : ""}
        </span>
        <span className={styles.spacer} />
        <Button size="small" variant="secondary" disabled={busy} onClick={() => onEdit(purchase)} icon={<Pencil size={14} />}>
          Edit
        </Button>
        {confirmDelete ? (
          <>
            <Button
              size="small"
              variant="error"
              disabled={busy}
              onClick={() => void act(() => deletePurchase(BOARD, purchase.id ?? 0), "Purchase deleted")}
            >
              Delete
            </Button>
            <Button size="small" variant="secondary" onClick={() => setConfirmDelete(false)}>
              Keep
            </Button>
          </>
        ) : (
          <button
            type="button"
            className={styles.iconButton}
            aria-label="Delete this purchase"
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 size={16} />
          </button>
        )}
      </div>
      <div className={styles.lines}>
        {purchase.items.map(item => (
          <div key={item.id} className={styles.row}>
            <span className={styles.lineName}>
              {item.name} × {item.qty}
            </span>
            {item.price !== null && (
              <span className={styles.hint}>
                {item.price} {purchase.currency}
              </span>
            )}
            {item.ignored && <span className={styles.hint}>not for a customer</span>}
            {(item.allocs ?? []).map(a => (
              <span key={`${a.orderNumber}:${a.sku}`} className={`${styles.chip} ${a.confirmed ? "" : styles.chipPending}`}>
                → #{a.orderNumber} · {a.qty}
                {a.confirmed ? "" : " · to confirm"}
              </span>
            ))}
            <span className={styles.spacer} />
            <select
              className={styles.select}
              aria-label={`Status of ${item.name}`}
              value={item.status ?? ""}
              disabled={busy}
              onChange={event =>
                void act(
                  () =>
                    setItem(BOARD, { id: item.id ?? 0, status: (event.target.value || null) as PurchaseStatus | null }),
                  "Product updated",
                )
              }
            >
              <option value="">as the order</option>
              {PURCHASE_STATUSES.map(status => (
                <option key={status} value={status}>
                  {PURCHASE_STATUS_NAMES[status]}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ---------- Page */

export const ProcurementPage = (): JSX.Element => {
  const [board, setBoard] = useState<ProcBoard | null>(null);
  const [tab, setTab] = useState<Tab>("orders");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [editing, setEditing] = useState<Purchase | null>(null);
  const [filter, setFilter] = useState<LineStatus | "all" | "manual">("all");
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    try {
      setBoard(await fetchBoard());
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : String(error) });
    }
  }, []);

  useEffect(
    function loadBoard() {
      void load();
    },
    [load],
  );

  useEffect(
    function followLuna() {
      if (!board?.lunaRunning) {
        return;
      }

      const timer = window.setTimeout(() => void load(), 8000);

      return () => window.clearTimeout(timer);
    },
    [board, load],
  );

  const act: Act = async (action, done) => {
    setBusy(true);
    setMessage(null);

    try {
      setBoard((await action()) as ProcBoard);

      if (done) {
        setMessage({ ok: true, text: done });
      }

      return true;
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : String(error) });

      return false;
    } finally {
      setBusy(false);
    }
  };

  const lines = useMemo(() => (board ? board.orders.flatMap(order => order.lines) : []), [board]);
  const toBuy = lines.filter(line => line.status === "not_ordered" || line.status === "problem");
  const pickups = (board?.purchases ?? []).filter(purchase => purchase.status === "at_pickup");
  const shownOrders = (board?.orders ?? []).filter(
    (order: ProcOrder) =>
      (filter === "all" ||
        (filter === "manual" ? (order.summary.manual ?? 0) > 0 : order.lines.some(line => line.status === filter))) &&
      matches(search, order.number, ...order.lines.map(line => line.name)),
  );
  const tabs: Array<[Tab, string, number]> = [
    ["orders", "Orders", board?.orders.length ?? 0],
    ["buy", "To buy", toBuy.length],
    ["pickup", "At pickup point", pickups.length],
    ["match", "To match", board?.queue.length ?? 0],
    ["purchases", "Purchases", board?.purchases.length ?? 0],
  ];

  const startPurchase = (source: Source, chosen: ProcLine[]): void =>
    setEditing({
      ...emptyPurchase(
        chosen.map(line => ({
          name: line.name,
          sourceSku: line.sourceSku,
          qty: Math.max(1, line.qty - line.covered),
          price: null,
          status: null,
          allocTo: [{ orderNumber: line.orderNumber, sku: line.sku, qty: Math.max(1, line.qty - line.covered) }],
        })),
      ),
      source,
    });

  return (
    <>
      <TopNav title="Procurement">
        <div className={styles.row}>
          {board?.lunaRunning && <span className={styles.hint}>Luna is matching…</span>}
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void act(runMatch, "Matched what was certain; Luna looks at the rest")}
            icon={<Sparkles size={16} />}
          >
            Match now
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => setEditing(emptyPurchase())} icon={<Plus size={16} />}>
            Add purchase
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => void load()} icon={<RefreshCw size={16} />}>
            Refresh
          </Button>
        </div>
      </TopNav>
      <div className={styles.page}>
        <div className={styles.hint}>
          Every paid order line is <b>not ordered → ordered → at the pickup point → in hand</b> (or a problem). The
          purchases you add move it automatically; any line can be set by hand and stays so until you put it back to
          Auto. Orders from before {board?.goLive ?? "tracking started"} are taken as in hand. Luna only matches your
          purchases to orders; ordering stays with you.
        </div>
        {message && <div className={message.ok ? styles.ok : styles.error}>{message.text}</div>}
        {editing && (
          <PurchaseEditor
            key={editing.id ?? "new"}
            initial={editing}
            busy={busy}
            onCancel={() => setEditing(null)}
            onSave={(purchase, origin) =>
              void act(() => savePurchase(BOARD, purchase, origin), "Purchase saved and matched").then(ok => {
                if (ok) {
                  setEditing(null);
                }
              })
            }
          />
        )}
        <div className={styles.tabs}>
          {tabs.map(([value, label, count]) => (
            <button
              key={value}
              type="button"
              className={`${styles.tab} ${tab === value ? styles.tabOn : ""}`}
              onClick={() => setTab(value)}
            >
              {label}
              <span className={styles.count}>{count}</span>
            </button>
          ))}
        </div>

        {!board ? (
          <Skeleton />
        ) : tab === "orders" ? (
          <>
            <div className={styles.row}>
              <input
                className={`${styles.input} ${styles.search}`}
                placeholder="Search: order number or product"
                aria-label="Search orders"
                value={search}
                onChange={event => setSearch(event.target.value)}
              />
              {(["all", ...LINE_STATUSES, "manual"] as const).map(value => (
                <button
                  key={value}
                  type="button"
                  className={`${styles.tab} ${filter === value ? styles.tabOn : ""}`}
                  onClick={() => setFilter(value)}
                >
                  {value === "all" ? "All" : value === "manual" ? "Set by hand" : LINE_STATUS_NAMES[value]}
                </button>
              ))}
              {search && (
                <button type="button" className={styles.iconButton} aria-label="Clear search" onClick={() => setSearch("")}>
                  <X size={16} />
                </button>
              )}
            </div>
            {shownOrders.length === 0 ? (
              <div className={styles.empty}>No orders here.</div>
            ) : (
              shownOrders.map(order => (
                <OrderBlock key={order.number} order={order} where={BOARD} busy={busy} act={act} orderId={order.orderId} />
              ))
            )}
          </>
        ) : tab === "buy" ? (
          <BuyTab lines={toBuy} busy={busy} act={act} onPurchase={startPurchase} />
        ) : tab === "pickup" ? (
          <PickupTab purchases={pickups} busy={busy} act={act} />
        ) : tab === "match" ? (
          <MatchTab queue={board.queue} lines={lines} busy={busy} act={act} />
        ) : board.purchases.length === 0 ? (
          <div className={styles.empty}>No purchases yet: press “Add purchase”.</div>
        ) : (
          board.purchases.map(purchase => (
            <PurchaseCard key={purchase.id} purchase={purchase} busy={busy} act={act} onEdit={setEditing} />
          ))
        )}
      </div>
    </>
  );
};
