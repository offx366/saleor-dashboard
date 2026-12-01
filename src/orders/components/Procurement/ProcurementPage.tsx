import { TopNav } from "@dashboard/components/AppLayout/TopNav";
import { Button, Skeleton } from "@saleor/macaw-ui-next";
import { Check, Pencil, Plus, RefreshCw, ShoppingCart, Sparkles, Trash2, Truck, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { defineMessages, useIntl } from "react-intl";

import {
  allocItem,
  createHubTransfer,
  deletePurchase,
  fetchBoard,
  fetchHubTransfers,
  type HubTransfer,
  type HubTransferItem,
  isSmolenskLine,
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
  receiveHubTransfer,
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

type Tab = "orders" | "buy" | "pickup" | "hub" | "match" | "purchases";

const hubMessages = defineMessages({
  hubTab: {
    id: '8kr+JW',
    defaultMessage: "Smolensk hub",
    description: "procurement tab label for Smolensk transit hub",
  },
  hubEmpty: {
    id: 'asX5TQ',
    defaultMessage: "Nothing is waiting in Smolensk or in transit via Evropochta.",
    description: "empty state for Smolensk hub tab",
  },
  waitingTitle: {
    id: 'yvjfcc',
    defaultMessage: "Waiting at Smolensk hub · {count}",
    description: "section heading for items waiting in Smolensk",
  },
  selectAll: {
    id: 'hmDgHc',
    defaultMessage: "Select all",
    description: "select all Smolensk items button",
  },
  clearSelection: {
    id: 'rVwHkV',
    defaultMessage: "Clear selection",
    description: "clear Smolensk item selection button",
  },
  atSmolenskBadge: {
    id: 'JSefzs',
    defaultMessage: "At Smolensk hub",
    description: "status pill for items at Smolensk hub",
  },
  trackingPlaceholder: {
    id: 'TefW0C',
    defaultMessage: "Evropochta tracking number (optional)",
    description: "placeholder for Evropochta tracking input",
  },
  notePlaceholder: {
    id: 'GoY3/p',
    defaultMessage: "Note (optional)",
    description: "placeholder for hub transfer note input",
  },
  dispatchButton: {
    id: '+7mS3i',
    defaultMessage: "Dispatch via Evropochta ({count})",
    description: "button to create Evropochta transfer",
  },
  inTransitTitle: {
    id: '2E1eNO',
    defaultMessage: "In transit via Evropochta → Nesvizh · {count}",
    description: "section heading for active Evropochta transfers",
  },
  inTransitBadge: {
    id: 'XrEXAi',
    defaultMessage: "Evropochta → BY",
    description: "status pill for transfer in transit via Evropochta",
  },
  receiveButton: {
    id: 'RN2Kv2',
    defaultMessage: "Received in Nesvizh → In hand",
    description: "button to mark Evropochta transfer received",
  },
  retryHub: {
    id: 'VBcEry',
    defaultMessage: "Retry",
    description: "button to retry loading hub transfers",
  },
  hubStaleWarning: {
    id: 'esXNYC',
    defaultMessage: "Could not refresh Smolensk hub transfers: {error}",
    description: "error banner when hub transfers fail to load",
  },
  pickupReadyTitle: {
    id: 'w/wlkp',
    defaultMessage: "Ready at Ozon / Wildberries pickup point · {count}",
    description: "heading for live marketplace parcels ready at pickup point",
  },
  pickupConfirmSmolensk: {
    id: 'f07Aig',
    defaultMessage: "At Smolensk hub",
    description: "button confirming pickup at Smolensk PVZ",
  },
  pickupConfirmFinal: {
    id: 'M98nY3',
    defaultMessage: "Picked up → In hand",
    description: "button confirming pickup at final fulfillment PVZ",
  },
  pickupPartialHint: {
    id: '2CE/wG',
    defaultMessage: "Partial arrival ({matched}/{needed}) — confirm once all units arrive",
    description: "hint when only part of a line quantity is ready at PVZ",
  },
  deadlineOverdue: {
    id: 'If6EDz',
    defaultMessage: "collect by {date} (overdue {days} day(s))",
    description: "pickup deadline label when overdue",
  },
  deadlineToday: {
    id: 'bFzFps',
    defaultMessage: "collect by {date} (today)",
    description: "pickup deadline label when due today",
  },
  deadlineDays: {
    id: '2HqwG9',
    defaultMessage: "collect by {date} ({days} day(s))",
    description: "pickup deadline label when due in future",
  },
  dispatchedOk: {
    id: 'Myw0Oq',
    defaultMessage: "Transfer #{id} dispatched via Evropochta ({advanced} of {total} line(s))",
    description: "success message after creating Evropochta transfer",
  },
  receivedAllOk: {
    id: 'FbnFHl',
    defaultMessage: "Transfer #{id} received in Nesvizh ({advanced} line(s) → in hand)",
    description: "success message when all transfer lines advanced to in hand",
  },
  receivedPartialOk: {
    id: 'V7wAuZ',
    defaultMessage: "Transfer #{id} received ({advanced} of {total} line(s) moved to in hand; others were already updated)",
    description: "success message when only some transfer lines advanced to in hand",
  },
});

const daysLeft = (iso: string | null): number | null => {
  if (!iso) {
    return null;
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);

  if (!match) {
    return null;
  }

  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const targetUtc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));

  return Math.round((targetUtc - todayUtc) / 86_400_000);
};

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

const formatArrivalSource = (source: string): string =>
  source === "wb" ? "Wildberries" : SOURCE_NAMES[source as Source] ?? source;

interface PickupTabProps {
  purchases: Purchase[];
  readyLines: ProcLine[];
  busy: boolean;
  act: Act;
}

const PickupTab = ({ purchases, readyLines, busy, act }: PickupTabProps): JSX.Element => {
  const intl = useIntl();

  const renderDeadline = (iso: string | null): JSX.Element | null => {
    const left = daysLeft(iso);

    if (!iso || left === null) {
      return null;
    }

    const text =
      left < 0
        ? intl.formatMessage(hubMessages.deadlineOverdue, { date: iso, days: Math.abs(left) })
        : left === 0
          ? intl.formatMessage(hubMessages.deadlineToday, { date: iso })
          : intl.formatMessage(hubMessages.deadlineDays, { date: iso, days: left });

    return <span className={left <= 2 ? styles.warn : styles.hint}>{text}</span>;
  };

  if (purchases.length === 0 && readyLines.length === 0) {
    return <div className={styles.empty}>Nothing is waiting at a pickup point.</div>;
  }

  return (
    <>
      {readyLines.length > 0 && (
        <section className={styles.group}>
          <h3 className={styles.groupTitle}>
            {intl.formatMessage(hubMessages.pickupReadyTitle, { count: readyLines.length })}
          </h3>
          {readyLines.map(line => {
            const arrival = line.arrival;
            const until = arrival?.pickupUntil ?? null;
            const smolensk = isSmolenskLine(line);
            const nextStatus: LineStatus = smolensk ? "at_smolensk" : "in_hand";
            const neededQty = Math.max(1, line.qty - (line.fulfilledQty ?? 0));
            const matchedQty = arrival?.covered ?? 0;
            const fullyCovered = matchedQty >= neededQty;

            return (
              <div key={`${line.orderNumber}:${line.sku}`} className={styles.line}>
                {line.image ? <img className={styles.image} src={line.image} alt="" /> : <span className={styles.image} />}
                <div className={styles.lineMain}>
                  <span className={styles.lineName}>
                    #{line.orderNumber} · {line.name} <b>× {line.qty}</b>
                  </span>
                  <div className={styles.row}>
                    {arrival && (
                      <span className={`${styles.arrivalChip} ${smolensk ? styles.arrivalChipSmolensk : ""}`}>
                        {formatArrivalSource(arrival.source)}
                        {smolensk ? " · Smolensk PVZ" : " · ready at PVZ"}
                        {!fullyCovered ? ` · ${matchedQty}/${neededQty}` : ""}
                      </span>
                    )}
                    {renderDeadline(until)}
                    {arrival?.pickupAddress && <span className={styles.hint}>{arrival.pickupAddress}</span>}
                    {!fullyCovered && (
                      <span className={styles.warn}>
                        {intl.formatMessage(hubMessages.pickupPartialHint, {
                          matched: matchedQty,
                          needed: neededQty,
                        })}
                      </span>
                    )}
                  </div>
                </div>
                <div className={styles.lineSide}>
                  <Button
                    size="small"
                    disabled={busy || !fullyCovered}
                    onClick={() =>
                      void act(
                        () =>
                          markLine(BOARD, {
                            orderNumber: line.orderNumber,
                            sku: line.sku,
                            status: nextStatus,
                            eta: line.eta,
                            note: line.note,
                          }),
                        smolensk
                          ? `#${line.orderNumber}: marked at Smolensk hub`
                          : `#${line.orderNumber}: picked up → in hand`,
                      )
                    }
                    icon={<Check size={14} />}
                  >
                    {intl.formatMessage(
                      smolensk ? hubMessages.pickupConfirmSmolensk : hubMessages.pickupConfirmFinal,
                    )}
                  </Button>
                </div>
              </div>
            );
          })}
        </section>
      )}
      {purchases.map(purchase => (
        <div key={purchase.id} className={styles.card}>
          <div className={styles.cardHead}>
            <b>
              {SOURCE_NAMES[purchase.source]} {purchase.supplierOrder ?? ""}
            </b>
            {purchase.pickupCode && <span className={styles.code}>{purchase.pickupCode}</span>}
            {renderDeadline(purchase.pickupUntil)}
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
      ))}
    </>
  );
};

/* ---------- Smolensk hub → Evropochta → Nesvizh */

interface SmolenskHubTabProps {
  atSmolensk: ProcLine[];
  transfers: HubTransfer[];
  lineLookup: Map<string, ProcLine>;
  busy: boolean;
  hubLoading: boolean;
  hubError: string | null;
  onRetryHub: () => void;
  onDispatch: (items: HubTransferItem[], trackingNumber: string, note: string) => Promise<boolean>;
  onReceive: (transferId: number) => Promise<boolean>;
}

const SmolenskHubTab = ({
  atSmolensk,
  transfers,
  lineLookup,
  busy,
  hubLoading,
  hubError,
  onRetryHub,
  onDispatch,
  onReceive,
}: SmolenskHubTabProps): JSX.Element => {
  const intl = useIntl();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [tracking, setTracking] = useState("");
  const [note, setNote] = useState("");
  const key = (line: Pick<ProcLine, "orderNumber" | "sku">): string => `${line.orderNumber}:${line.sku}`;
  const chosen = atSmolensk.filter(line => picked.has(key(line)));
  const actionsDisabled = busy || hubLoading || Boolean(hubError);

  const handleDispatch = async (): Promise<void> => {
    if (chosen.length === 0) {
      return;
    }

    const ok = await onDispatch(
      chosen.map(line => ({ orderNumber: line.orderNumber, sku: line.sku })),
      tracking.trim(),
      note.trim(),
    );

    if (ok) {
      setPicked(new Set());
      setTracking("");
      setNote("");
    }
  };

  return (
    <>
      {hubError && (
        <div className={`${styles.error} ${styles.row}`}>
          <span>{intl.formatMessage(hubMessages.hubStaleWarning, { error: hubError })}</span>
          <span className={styles.spacer} />
          <Button size="small" variant="secondary" disabled={hubLoading} onClick={onRetryHub}>
            {intl.formatMessage(hubMessages.retryHub)}
          </Button>
        </div>
      )}
      {!hubError && atSmolensk.length === 0 && transfers.length === 0 && (
        <div className={styles.empty}>{intl.formatMessage(hubMessages.hubEmpty)}</div>
      )}
      {atSmolensk.length > 0 && (
        <section className={styles.group}>
          <div className={styles.row}>
            <h3 className={styles.groupTitle}>
              {intl.formatMessage(hubMessages.waitingTitle, { count: atSmolensk.length })}
            </h3>
            <span className={styles.spacer} />
            <Button
              size="small"
              variant="secondary"
              disabled={actionsDisabled}
              onClick={() =>
                setPicked(chosen.length === atSmolensk.length ? new Set() : new Set(atSmolensk.map(key)))
              }
            >
              {intl.formatMessage(
                chosen.length === atSmolensk.length ? hubMessages.clearSelection : hubMessages.selectAll,
              )}
            </Button>
          </div>
          {atSmolensk.map(line => (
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
                    #{line.orderNumber} · {line.name} <b>× {line.qty}</b>
                  </span>
                </label>
                <div className={styles.row}>
                  <span className={styles.hint}>SKU {line.sku}</span>
                  {line.note && <span className={styles.hint}>“{line.note}”</span>}
                  {line.arrival?.pickupAddress && <span className={styles.hint}>{line.arrival.pickupAddress}</span>}
                </div>
              </div>
              <div className={styles.lineSide}>
                <span className={`${styles.pill} ${toneClass("at_smolensk")}`}>
                  {intl.formatMessage(hubMessages.atSmolenskBadge)}
                </span>
              </div>
            </div>
          ))}
          <div className={styles.card}>
            <div className={styles.row}>
              <input
                className={styles.input}
                placeholder={intl.formatMessage(hubMessages.trackingPlaceholder)}
                aria-label={intl.formatMessage(hubMessages.trackingPlaceholder)}
                value={tracking}
                onChange={event => setTracking(event.target.value)}
              />
              <input
                className={styles.input}
                placeholder={intl.formatMessage(hubMessages.notePlaceholder)}
                aria-label={intl.formatMessage(hubMessages.notePlaceholder)}
                value={note}
                onChange={event => setNote(event.target.value)}
              />
              <Button
                size="small"
                disabled={actionsDisabled || chosen.length === 0}
                onClick={() => void handleDispatch()}
                icon={<Truck size={14} />}
              >
                {intl.formatMessage(hubMessages.dispatchButton, { count: chosen.length })}
              </Button>
            </div>
          </div>
        </section>
      )}
      {transfers.length > 0 && (
        <section className={styles.group}>
          <h3 className={styles.groupTitle}>
            {intl.formatMessage(hubMessages.inTransitTitle, { count: transfers.length })}
          </h3>
          {transfers.map(transfer => (
            <div key={transfer.id} className={styles.card}>
              <div className={styles.cardHead}>
                <b>
                  Transfer #{transfer.id} · {transfer.carrier}
                </b>
                <span className={`${styles.pill} ${toneClass("in_transit_hub")}`}>
                  {intl.formatMessage(hubMessages.inTransitBadge)}
                </span>
                {transfer.trackingNumber && <span className={styles.code}>{transfer.trackingNumber}</span>}
                {transfer.createdAt && <span className={styles.hint}>sent {transfer.createdAt.slice(0, 10)}</span>}
                {transfer.note && <span className={styles.hint}>“{transfer.note}”</span>}
                <span className={styles.spacer} />
                <Button
                  size="small"
                  disabled={actionsDisabled}
                  onClick={() => void onReceive(transfer.id)}
                  icon={<Check size={14} />}
                >
                  {intl.formatMessage(hubMessages.receiveButton)}
                </Button>
              </div>
              <div className={styles.chips}>
                {transfer.items.map(item => {
                  const found = lineLookup.get(`${item.orderNumber}:${item.sku}`);

                  return (
                    <span key={`${item.orderNumber}:${item.sku}`} className={styles.chip}>
                      #{item.orderNumber} · {found ? `${found.name} × ${found.qty}` : item.sku}
                    </span>
                  );
                })}
              </div>
            </div>
          ))}
        </section>
      )}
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
  const intl = useIntl();
  const [board, setBoard] = useState<ProcBoard | null>(null);
  const [hubTransfers, setHubTransfers] = useState<HubTransfer[]>([]);
  const [hubAtSmolensk, setHubAtSmolensk] = useState<ProcLine[]>([]);
  const [hubLoading, setHubLoading] = useState(false);
  const [hubError, setHubError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("orders");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [editing, setEditing] = useState<Purchase | null>(null);
  const [filter, setFilter] = useState<LineStatus | "all" | "manual">("all");
  const [search, setSearch] = useState("");
  const boardReqRef = useRef(0);
  const hubReqRef = useRef(0);

  const refreshBoard = useCallback(async (): Promise<boolean> => {
    const reqId = ++boardReqRef.current;

    try {
      const nextBoard = await fetchBoard();

      if (reqId !== boardReqRef.current) {
        return true;
      }

      setBoard(nextBoard);

      return true;
    } catch (error) {
      if (reqId === boardReqRef.current) {
        setMessage({ ok: false, text: error instanceof Error ? error.message : String(error) });
      }

      return false;
    }
  }, []);

  const refreshHub = useCallback(async (): Promise<boolean> => {
    const reqId = ++hubReqRef.current;

    setHubLoading(true);

    try {
      const data = await fetchHubTransfers();

      if (reqId !== hubReqRef.current) {
        return true;
      }

      setHubTransfers(data.transfers);
      setHubAtSmolensk(data.atSmolensk);
      setHubError(null);

      return true;
    } catch (error) {
      if (reqId === hubReqRef.current) {
        setHubError(error instanceof Error ? error.message : String(error));
      }

      return false;
    } finally {
      if (reqId === hubReqRef.current) {
        setHubLoading(false);
      }
    }
  }, []);

  const load = useCallback((): void => {
    void refreshBoard();
    void refreshHub();
  }, [refreshBoard, refreshHub]);

  useEffect(
    function loadBoard() {
      load();
    },
    [load],
  );

  useEffect(
    function followLuna() {
      if (!board?.lunaRunning) {
        return;
      }

      const timer = window.setTimeout(() => void refreshBoard(), 8000);

      return () => window.clearTimeout(timer);
    },
    [board, refreshBoard],
  );

  const act: Act = async (action, done) => {
    setBusy(true);
    setMessage(null);

    try {
      const nextBoard = (await action()) as ProcBoard;

      boardReqRef.current += 1;
      setBoard(nextBoard);
      void refreshHub();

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

  const dispatchHub = async (
    items: HubTransferItem[],
    trackingNumber: string,
    note: string,
  ): Promise<boolean> => {
    setBusy(true);
    setMessage(null);

    try {
      const result = await createHubTransfer({
        items,
        trackingNumber: trackingNumber || null,
        carrier: "evropochta",
        note: note || null,
      });

      const [, hubOk] = await Promise.all([refreshBoard(), refreshHub()]);

      setMessage({
        ok: hubOk,
        text: intl.formatMessage(hubMessages.dispatchedOk, {
          id: result.id,
          advanced: result.advanced,
          total: result.itemCount,
        }),
      });

      return true;
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : String(error) });

      return false;
    } finally {
      setBusy(false);
    }
  };

  const receiveHub = async (transferId: number): Promise<boolean> => {
    setBusy(true);
    setMessage(null);

    try {
      const result = await receiveHubTransfer({ transferId });
      const [, hubOk] = await Promise.all([refreshBoard(), refreshHub()]);

      setMessage({
        ok: hubOk,
        text:
          result.advanced < result.itemCount
            ? intl.formatMessage(hubMessages.receivedPartialOk, {
                id: result.id,
                advanced: result.advanced,
                total: result.itemCount,
              })
            : intl.formatMessage(hubMessages.receivedAllOk, {
                id: result.id,
                advanced: result.advanced,
              }),
      });

      return true;
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : String(error) });

      return false;
    } finally {
      setBusy(false);
    }
  };

  const lines = useMemo(() => (board ? board.orders.flatMap(order => order.lines) : []), [board]);
  const lineLookup = useMemo(
    () => new Map(lines.map(line => [`${line.orderNumber}:${line.sku}`, line])),
    [lines],
  );
  const toBuy = lines.filter(line => line.status === "not_ordered" || line.status === "problem");
  const pickups = (board?.purchases ?? []).filter(purchase => purchase.status === "at_pickup");
  const readyLines = lines.filter(
    line =>
      !line.shipped &&
      line.status === "at_pickup" &&
      Boolean(line.arrival && !line.arrival.gone && line.arrival.state === "ready_for_pickup"),
  );
  const smolenskLines = useMemo(() => {
    const out = lines.filter(line => line.status === "at_smolensk");

    for (const extra of hubAtSmolensk) {
      if (!lineLookup.has(`${extra.orderNumber}:${extra.sku}`)) {
        out.push(extra);
      }
    }

    return out;
  }, [hubAtSmolensk, lineLookup, lines]);
  const shownOrders = (board?.orders ?? []).filter(
    (order: ProcOrder) =>
      (filter === "all" ||
        (filter === "manual" ? (order.summary.manual ?? 0) > 0 : order.lines.some(line => line.status === filter))) &&
      matches(search, order.number, ...order.lines.map(line => line.name)),
  );
  const tabs: Array<[Tab, string, number]> = [
    ["orders", "Orders", board?.orders.length ?? 0],
    ["buy", "To buy", toBuy.length],
    ["pickup", "At pickup point", pickups.length + readyLines.length],
    ["hub", intl.formatMessage(hubMessages.hubTab), smolenskLines.length + hubTransfers.length],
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
          <Button variant="secondary" disabled={busy} onClick={load} icon={<RefreshCw size={16} />}>
            Refresh
          </Button>
        </div>
      </TopNav>
      <div className={styles.page}>
        <div className={styles.hint}>
          Every paid order line is{" "}
          <b>not ordered → ordered → at pickup → (Smolensk hub → Evropochta → BY) → in hand</b> (or a problem).
          Fulfilled orders are automatically in hand; live Ozon/Wildberries pickup and ETA updates flow in
          automatically. Any line can be set by hand until put back to Auto. Orders from before{" "}
          {board?.goLive ?? "tracking started"} are taken as in hand.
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
          <PickupTab purchases={pickups} readyLines={readyLines} busy={busy} act={act} />
        ) : tab === "hub" ? (
          <SmolenskHubTab
            atSmolensk={smolenskLines}
            transfers={hubTransfers}
            lineLookup={lineLookup}
            busy={busy}
            hubLoading={hubLoading}
            hubError={hubError}
            onRetryHub={() => void refreshHub()}
            onDispatch={dispatchHub}
            onReceive={receiveHub}
          />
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
