import { TopNav } from "@dashboard/components/AppLayout/TopNav";
import { Button, Skeleton } from "@saleor/macaw-ui-next";
import { RefreshCw, X } from "lucide-react";
import { type MouseEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useHistory, useLocation } from "react-router";

import { type Board, fetchBoard, type OfferAction, type OfferRow } from "./api";
import { OfferPanel } from "./OfferPanel";
import styles from "./Offers.module.css";
import {
  DEFAULT_FILTERS,
  DEFAULT_FLOOR,
  discount,
  filterOffers,
  type Filters,
  FLOORS,
  formatAt,
  formatMoney,
  formatPct,
  formatWait,
  marginTone,
  SHOP_NAMES,
  STATUS_LABELS,
  type Tab,
  tabCounts,
  TABS,
  waitTone,
} from "./utils";

const REFRESH_MS = 60_000;
const FILTERS_KEY = "offers-filters";
const FLOOR_KEY = "offers-margin-floor";

const readStored = <T,>(key: string, fallback: T): T => {
  try {
    const raw = window.localStorage.getItem(key);

    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};

const store = (key: string, value: unknown): void => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // a per-browser convenience only
  }
};

const WAIT_CLASS = { critical: styles.waitCritical, warning: styles.waitWarning, calm: "" };

const OfferTableRow = ({
  row,
  floor,
  target,
  nowMs,
  selected,
  onOpen,
}: {
  row: OfferRow;
  floor: number;
  target: number;
  nowMs: number;
  selected: boolean;
  onOpen: (key: string, step: OfferAction | null) => void;
}): JSX.Element => {
  const wait = row.waitingSince
    ? Math.max(0, Math.floor((nowMs - Date.parse(row.waitingSince)) / 1000))
    : null;
  const off = discount(row);
  const tone = marginTone(row.atOffer?.margin, floor, target);
  const quick =
    (step: OfferAction) =>
    (event: MouseEvent): void => {
      event.stopPropagation();
      onOpen(row.key, step);
    };

  return (
    <tr
      tabIndex={0}
      className={selected ? styles.selected : ""}
      onClick={() => onOpen(row.key, null)}
      onKeyDown={event => {
        if (event.key === "Enter") {
          onOpen(row.key, null);
        }
      }}
      data-test-id="offer-row"
    >
      <td>
        <div className={styles.product}>
          {row.product.image ? (
            <img className={styles.thumb} src={row.product.image} alt="" loading="lazy" />
          ) : (
            <span className={styles.thumb} />
          )}
          <div style={{ minWidth: 0 }}>
            <div className={styles.name} title={row.product.name}>
              {row.product.name}
            </div>
            <span className={`${styles.shop} ${styles[`shop_${row.shop}`]}`}>
              {SHOP_NAMES[row.shop]}
            </span>
            {row.legacy && <span className={styles.tag}> old system</span>}
          </div>
        </div>
      </td>
      <td>
        <div>{row.customer.name || row.customer.email}</div>
        <div className={styles.sub}>
          {row.customer.name ? `${row.customer.email} · ` : ""}
          {formatAt(row.createdAt)}
        </div>
      </td>
      <td className={styles.num}>{formatMoney(row.listPrice, row.currency)}</td>
      <td className={styles.num}>
        <b>{formatMoney(row.buyerPrice, row.currency)}</b>
        <div className={styles.sub}>
          {off !== null ? `−${formatPct(off)}` : ""}
          {row.ourCounter ? ` · ours ${formatMoney(row.ourCounter, row.currency)}` : ""}
        </div>
      </td>
      <td className={styles.num}>
        {row.cost ? (
          formatMoney(row.cost, row.currency)
        ) : (
          <span className={styles.sub}>no cost</span>
        )}
      </td>
      <td className={styles.num}>
        {row.atOffer ? (
          <>
            <span className={styles[`tone_${tone}`]}>
              {formatMoney(row.atOffer.net, row.currency)}
            </span>
            <div className={`${styles.sub} ${styles[`tone_${tone}`]}`}>
              {formatPct(row.atOffer.margin)}
            </div>
          </>
        ) : (
          "—"
        )}
      </td>
      <td className={styles.num}>
        {formatMoney(row.lowestPrice, row.currency)}
        {row.lowestPrice !== null && row.listPrice !== null && row.lowestPrice > row.listPrice && (
          <div className={`${styles.sub} ${styles.tone_low}`}>above our price</div>
        )}
      </td>
      <td>
        <span className={`${styles.chip} ${styles[`st_${row.status}`]}`}>
          {STATUS_LABELS[row.status]}
        </span>
        {row.order && (
          <div className={styles.sub}>
            #{row.order.number} {row.order.state === "paid" ? "paid" : row.order.state}
          </div>
        )}
      </td>
      <td className={styles.num}>
        {wait !== null && (row.status === "needs_reply" || row.status === "expired") ? (
          <span className={`${styles.wait} ${WAIT_CLASS[waitTone(wait)]}`}>{formatWait(wait)}</span>
        ) : (
          <span className={styles.sub}>—</span>
        )}
      </td>
      <td>
        {row.canAct && (
          <div className={styles.actions}>
            <button
              type="button"
              className={`${styles.mini} ${styles.miniGood}`}
              onClick={quick("accept")}
            >
              Accept
            </button>
            <button
              type="button"
              className={styles.mini}
              onClick={quick("counter")}
              disabled={row.countersLeft === 0}
            >
              Counter
            </button>
            <button
              type="button"
              className={`${styles.mini} ${styles.miniBad}`}
              onClick={quick("decline")}
            >
              Decline
            </button>
          </div>
        )}
      </td>
    </tr>
  );
};

export const OffersPage = (): JSX.Element => {
  const history = useHistory();
  const location = useLocation();
  const urlQuery = new URLSearchParams(location.search).get("q") ?? "";
  const [floor, setFloor] = useState<number>(() => {
    const saved = readStored<number>(FLOOR_KEY, DEFAULT_FLOOR);

    return FLOORS.includes(saved) ? saved : DEFAULT_FLOOR;
  });
  const [filters, setFilters] = useState<Filters>(() => ({
    ...DEFAULT_FILTERS,
    ...readStored<Partial<Filters>>(FILTERS_KEY, {}),
    query: urlQuery,
  }));
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<{ key: string; step: OfferAction | null } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const load = useCallback(async () => {
    setLoading(true);

    try {
      setBoard(await fetchBoard(floor));
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoading(false);
      setNowMs(Date.now());
    }
  }, [floor]);

  useEffect(
    function refreshEveryMinute() {
      void load();

      const timer = window.setInterval(() => void load(), REFRESH_MS);

      return () => window.clearInterval(timer);
    },
    [load],
  );

  useEffect(
    function rememberFiltersAndFloor() {
      const { query: _query, ...rest } = filters;

      store(FILTERS_KEY, rest);
      store(FLOOR_KEY, floor);
    },
    [filters, floor],
  );

  const update = (patch: Partial<Filters>): void => {
    setFilters(current => ({ ...current, ...patch }));

    if ("query" in patch && urlQuery) {
      history.replace(location.pathname);
    }
  };

  const offers = useMemo(() => board?.offers ?? [], [board]);
  const shown = useMemo(() => filterOffers(offers, filters), [offers, filters]);
  const counts = useMemo(() => tabCounts(offers, filters.shop), [offers, filters.shop]);
  const target = board?.catalogTarget ?? 0.4;
  const selected = open ? (offers.find(row => row.key === open.key) ?? null) : null;
  const oldestWait = useMemo(() => {
    const waits = offers
      .filter(
        row =>
          row.status === "needs_reply" &&
          row.waitingSince &&
          (!filters.shop || row.shop === filters.shop),
      )
      .map(row => Math.floor((nowMs - Date.parse(row.waitingSince as string)) / 1000));

    return waits.length ? Math.max(...waits) : null;
  }, [offers, filters.shop, nowMs]);

  const replaceRow = (row: OfferRow): void => {
    setBoard(current =>
      current
        ? {
            ...current,
            offers: current.offers.map(item => (item.key === row.key ? { ...item, ...row } : item)),
          }
        : current,
    );
  };

  const setTab = (tab: Tab): void => update({ tab, query: "" });

  return (
    <>
      <TopNav title="Offers">
        <div className={styles.row}>
          {board && <span className={styles.hint}>Updated {formatAt(board.at)}</span>}
          <label className={styles.hint} htmlFor="offers-floor">
            Margin floor
          </label>
          <select
            id="offers-floor"
            className={styles.select}
            value={floor}
            onChange={event => setFloor(Number(event.target.value))}
          >
            {FLOORS.map(value => (
              <option key={value} value={value}>
                {formatPct(value)}
              </option>
            ))}
          </select>
          <Button
            variant="secondary"
            disabled={loading}
            onClick={() => void load()}
            icon={<RefreshCw size={16} />}
          >
            Refresh
          </Button>
        </div>
      </TopNav>
      <div className={styles.page}>
        {error && <div className={styles.error}>Could not load the offers: {error}</div>}

        <div className={styles.summary}>
          <button
            type="button"
            className={`${styles.stat} ${counts.needs_reply ? styles.statHot : ""} ${filters.tab === "needs_reply" && !filters.query ? styles.statOn : ""}`}
            onClick={() => setTab("needs_reply")}
          >
            <b>{counts.needs_reply}</b>
            <span>need a reply</span>
          </button>
          <button
            type="button"
            className={`${styles.stat} ${counts.needs_reply ? styles.statHot : ""}`}
            onClick={() => setTab("needs_reply")}
          >
            <b>{formatWait(oldestWait)}</b>
            <span>longest wait</span>
          </button>
          <button
            type="button"
            className={`${styles.stat} ${filters.tab === "expired" && !filters.query ? styles.statOn : ""}`}
            onClick={() => setTab("expired")}
          >
            <b>{counts.expired}</b>
            <span>expired with no reply</span>
          </button>
          <button
            type="button"
            className={`${styles.stat} ${filters.tab === "accepted" && !filters.query ? styles.statOn : ""}`}
            onClick={() => setTab("accepted")}
          >
            <b>{counts.accepted}</b>
            <span>accepted, not bought</span>
          </button>
          <button
            type="button"
            className={`${styles.stat} ${filters.tab === "bought" && !filters.query ? styles.statOn : ""}`}
            onClick={() => setTab("bought")}
          >
            <b>{counts.bought}</b>
            <span>bought after an offer</span>
          </button>
        </div>

        <div className={styles.row} role="tablist">
          {TABS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={filters.tab === value && !filters.query}
              className={`${styles.stat} ${filters.tab === value && !filters.query ? styles.statOn : ""}`}
              style={{ padding: "4px 12px" }}
              onClick={() => setTab(value)}
            >
              <span style={{ color: "inherit" }}>{label}</span>
              <span>{counts[value]}</span>
            </button>
          ))}
        </div>

        <div className={styles.row}>
          <input
            className={`${styles.input} ${styles.search}`}
            placeholder="Search: product, SKU, customer, order #"
            aria-label="Search offers"
            value={filters.query}
            onChange={event => update({ query: event.target.value })}
          />
          {filters.query && (
            <Button variant="tertiary" onClick={() => update({ query: "" })} icon={<X size={16} />}>
              Clear
            </Button>
          )}
          <select
            className={styles.select}
            aria-label="Shop"
            value={filters.shop}
            onChange={event => update({ shop: event.target.value as Filters["shop"] })}
          >
            <option value="">Both shops</option>
            <option value="ghw">GlobalHealingWeb</option>
            <option value="rus">RusLibrary</option>
          </select>
          <span className={styles.spacer} />
          {board && (
            <span className={styles.hint}>
              {shown.length} of {offers.length}
              {filters.query ? " · searching every status" : ""} · margin: green from{" "}
              {formatPct(target)}, amber from {formatPct(floor)}
            </span>
          )}
        </div>

        {!board && !error ? (
          <Skeleton />
        ) : shown.length === 0 ? (
          <div className={styles.empty}>
            {filters.tab === "needs_reply" && !filters.query
              ? "Every offer has an answer."
              : "Nothing here."}
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Customer</th>
                  <th className={styles.num}>They saw</th>
                  <th className={styles.num}>Offer</th>
                  <th className={styles.num}>Cost</th>
                  <th className={styles.num}>Net at offer</th>
                  <th className={styles.num}>Lowest for {formatPct(floor)}</th>
                  <th>Status</th>
                  <th className={styles.num}>Waiting</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map(row => (
                  <OfferTableRow
                    key={row.key}
                    row={row}
                    floor={floor}
                    target={target}
                    nowMs={nowMs}
                    selected={open?.key === row.key}
                    onOpen={(key, step) => setOpen({ key, step })}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {selected && board && open && (
        <OfferPanel
          row={selected}
          floor={floor}
          target={target}
          acceptGives={board.shops[selected.shop]?.acceptGives ?? "contact_support"}
          initialStep={open.step}
          nowMs={nowMs}
          onClose={() => setOpen(null)}
          onAnswered={row => replaceRow(row)}
          onStale={() => void load()}
        />
      )}
    </>
  );
};
