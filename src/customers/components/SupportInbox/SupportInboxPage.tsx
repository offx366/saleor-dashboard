import { TopNav } from "@dashboard/components/AppLayout/TopNav";
import useNavigator from "@dashboard/hooks/useNavigator";
import { Button, Skeleton } from "@saleor/macaw-ui-next";
import { Pencil, RefreshCw, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHistory, useLocation } from "react-router";

import { customerSupportTicketUrl } from "../../urls";
import { type Board, fetchBoard, fetchCounts, SHOP_NAMES, syncNow, type TicketRow } from "./api";
import { JunkAccounts } from "./JunkAccounts";
import { PromptDialog } from "./PromptDialog";
import styles from "./SupportInbox.module.css";
import {
  CHANNEL_LABELS,
  DEFAULT_FILTERS,
  displayName,
  type Filters,
  filterTickets,
  formatAt,
  formatWait,
  LAST_BY_LABELS,
  liveWait,
  PAYMENT_LABELS,
  STATUS_LABELS,
  summarize,
  type Tab,
  tabCounts,
  TABS,
  waitTone,
} from "./utils";

const REFRESH_MS = 60_000;
const FILTERS_KEY = "support-inbox-filters";
const SORT_VERSION = 2;

const loadFilters = (query: string): Filters => {
  try {
    const saved = JSON.parse(
      window.localStorage.getItem(FILTERS_KEY) || "{}",
    ) as Partial<Filters> & { sortVersion?: number };

    return {
      ...DEFAULT_FILTERS,
      ...saved,
      query,
      sort: saved.sortVersion === SORT_VERSION && saved.sort === "wait" ? "wait" : "newest",
    };
  } catch {
    return { ...DEFAULT_FILTERS, query };
  }
};

const WAIT_CLASS = {
  critical: styles.waitCritical,
  warning: styles.waitWarning,
  calm: "",
  none: styles.waitNone,
};

const OrderCell = ({ ticket }: { ticket: TicketRow }): JSX.Element => {
  const order = ticket.order;

  if (!order) {
    return <span className={styles.sub}>No order</span>;
  }

  const problem = order.procurement?.status === "problem";

  return (
    <div className={styles.orderCell}>
      <div>
        <b>#{order.number}</b>{" "}
        <span className={styles.sub}>
          ${order.total} · {PAYMENT_LABELS[order.payment] ?? order.payment}
        </span>
      </div>
      <div
        className={styles.items}
        title={order.items.map(item => `${item.name} ×${item.qty}`).join("\n")}
      >
        {order.items.map(item => `${item.name} ×${item.qty}`).join(" · ")}
        {order.moreItems ? ` +${order.moreItems}` : ""}
      </div>
      <div className={styles.tags}>
        <span className={styles.tag}>{order.fulfilment}</span>
        {order.procurement && order.procurement.status !== "in_hand" && (
          <span className={`${styles.tag} ${problem ? styles.problem : ""}`}>
            Buying: {order.procurement.label}
          </span>
        )}
        {order.tracking && (
          <span className={`${styles.tag} ${styles.mono}`}>{order.tracking.number}</span>
        )}
      </div>
    </div>
  );
};

const TicketTableRow = ({
  ticket,
  now,
  onOpen,
}: {
  ticket: TicketRow;
  now: number;
  onOpen: (id: number) => void;
}): JSX.Element => {
  const wait = liveWait(ticket, now);
  const lastBy = ticket.lastBy ?? "customer";

  return (
    <tr
      tabIndex={0}
      className={ticket.status === "new" ? styles.unseen : ""}
      onClick={() => onOpen(ticket.id)}
      onKeyDown={event => {
        if (event.key === "Enter") {
          onOpen(ticket.id);
        }
      }}
      data-test-id="support-ticket-row"
    >
      <td className={styles.activity}>
        <span className={lastBy === "customer" ? styles.lastCustomer : styles.lastUs}>
          {LAST_BY_LABELS[lastBy] ?? lastBy}
        </span>
        <div className={styles.sub}>
          {formatAt(ticket.lastAt)}
          {ticket.lastAt != null && ` · ${formatWait(Math.max(0, now - ticket.lastAt))} ago`}
        </div>
      </td>
      <td
        title={
          ticket.waitingSince ? `Unanswered since ${formatAt(ticket.waitingSince)}` : undefined
        }
      >
        <span className={`${styles.wait} ${WAIT_CLASS[waitTone(wait)]}`}>{formatWait(wait)}</span>
      </td>
      <td>
        <span className={`${styles.chip} ${styles[`st_${ticket.status}`]}`}>
          {STATUS_LABELS[ticket.status]}
        </span>
        {ticket.thanksOnly && <div className={styles.sub}>Only a “thank you”</div>}
      </td>
      <td>
        <div className={styles.who}>{displayName(ticket)}</div>
        {ticket.email && ticket.name && <div className={styles.sub}>{ticket.email}</div>}
        {ticket.anonymous && <div className={styles.sub}>No email given</div>}
      </td>
      <td>
        <span className={`${styles.shop} ${styles[`shop_${ticket.store}`]}`}>
          {SHOP_NAMES[ticket.store]}
        </span>
        <div className={styles.tags}>
          {ticket.channels.map(channel => (
            <span key={channel} className={styles.tag}>
              {CHANNEL_LABELS[channel] ?? channel}
            </span>
          ))}
          {ticket.junkRescued && (
            <span className={`${styles.tag} ${styles.tagWarn}`}>was in Junk</span>
          )}
          {ticket.kind === "partner" && (
            <span className={`${styles.tag} ${styles.tagAccent}`}>Partner</span>
          )}
        </div>
      </td>
      <td>
        <div className={styles.subject}>{ticket.subject || "(no subject)"}</div>
        <div className={styles.snippet}>{ticket.snippet}</div>
        {ticket.status === "spam" && ticket.kindReason && (
          <div className={`${styles.sub} ${styles.why}`}>Why spam: {ticket.kindReason}</div>
        )}
      </td>
      <td>
        <OrderCell ticket={ticket} />
      </td>
    </tr>
  );
};

export const SupportInboxPage = (): JSX.Element => {
  const navigate = useNavigator();
  const history = useHistory();
  const location = useLocation();
  const urlQuery = new URLSearchParams(location.search).get("q") ?? "";
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>(() => loadFilters(urlQuery));
  const [promptOpen, setPromptOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncRequest, setSyncRequest] = useState<{ after: number } | null>(null);
  const requestId = useRef(0);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  const load = useCallback(async () => {
    const id = ++requestId.current;

    try {
      const result = await fetchBoard();

      if (id === requestId.current) {
        setBoard(result);
        setError(null);
        setNow(Math.floor(Date.now() / 1000));
      }
    } catch (reason) {
      if (id === requestId.current) {
        setError(reason instanceof Error ? reason.message : String(reason));
      }
    }
  }, []);

  useEffect(
    function refreshTheInbox() {
      const refresh = () => {
        if (document.visibilityState === "visible") void load();
      };

      void load();
      const timer = window.setInterval(refresh, REFRESH_MS);

      document.addEventListener("visibilitychange", refresh);

      return () => {
        window.clearInterval(timer);
        document.removeEventListener("visibilitychange", refresh);
        requestId.current += 1;
      };
    },
    [load],
  );

  useEffect(
    function waitForTheMailCheck() {
      if (!syncRequest) return;
      let active = true;
      let timer: number;
      const deadline = Date.now() + 4 * 60_000;

      const check = async (): Promise<void> => {
        const status = await fetchCounts().catch(() => null);

        if (!active) return;

        if ((status?.syncedAt ?? 0) > syncRequest.after) {
          await load();
        } else if (Date.now() < deadline) {
          timer = window.setTimeout(() => void check(), 6000);

          return;
        } else {
          setError(
            "The mail check is taking longer than usual. The inbox will refresh when it finishes.",
          );
        }

        if (active) {
          setSyncing(false);
          setSyncRequest(null);
        }
      };

      timer = window.setTimeout(() => void check(), 6000);

      return () => {
        active = false;
        window.clearTimeout(timer);
      };
    },
    [load, syncRequest],
  );

  useEffect(
    function rememberTheFilters() {
      try {
        const { query: _query, ...rest } = filters;

        window.localStorage.setItem(
          FILTERS_KEY,
          JSON.stringify({ ...rest, sortVersion: SORT_VERSION }),
        );
      } catch {
        // per-browser convenience only
      }
    },
    [filters],
  );

  const update = (patch: Partial<Filters>): void => {
    setFilters(current => ({ ...current, ...patch }));

    if ("query" in patch && urlQuery) {
      history.replace(location.pathname);
    }
  };

  const tickets = useMemo(() => board?.tickets ?? [], [board]);
  const shown = useMemo(() => filterTickets(tickets, filters, now), [tickets, filters, now]);
  const counts = useMemo(() => tabCounts(tickets), [tickets]);
  const summary = useMemo(() => summarize(tickets, now), [tickets, now]);
  const syncedAgo = board?.sync.at ? formatWait(now - board.sync.at) : null;

  const runSync = async (): Promise<void> => {
    setSyncing(true);
    setError(null);

    try {
      const result = await syncNow();

      if (!result.started) {
        throw new Error("Could not start the mail check.");
      }

      setSyncRequest({ after: result.previousAt ?? board?.sync.at ?? 0 });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setSyncing(false);
    }
  };

  const setTab = (tab: Tab): void => update({ tab, query: "" });

  return (
    <>
      <TopNav title="Support inbox">
        <div className={styles.row}>
          {syncedAgo && (
            <span className={styles.hint}>
              {syncing ? "Reading mail and chats…" : `Synced ${syncedAgo} ago`}
            </span>
          )}
          <Button
            variant="secondary"
            onClick={() => setPromptOpen(true)}
            icon={<Pencil size={16} />}
          >
            AI prompt
          </Button>
          <Button
            variant="secondary"
            disabled={syncing}
            onClick={() => void runSync()}
            icon={<RefreshCw size={16} />}
          >
            {syncing ? "Checking mail and chats…" : "Check mail now"}
          </Button>
        </div>
      </TopNav>
      <div className={styles.page}>
        {error && <div className={styles.error}>{error}</div>}
        {board && board.sync.errors.length > 0 && (
          <div className={styles.warnBox}>
            The last sync could not read everything: {board.sync.errors.slice(0, 3).join("; ")}
          </div>
        )}

        <div className={styles.summary}>
          <button
            type="button"
            className={`${styles.stat} ${styles.statHot}`}
            onClick={() => setTab("reply")}
          >
            <b>{summary.needReply}</b>
            <span>need a reply</span>
          </button>
          <button
            type="button"
            className={`${styles.stat} ${styles.statHot}`}
            onClick={() => update({ tab: "reply", query: "", sort: "wait" })}
          >
            <b>{formatWait(summary.oldestWait)}</b>
            <span>longest unanswered</span>
          </button>
          <button type="button" className={styles.stat} onClick={() => setTab("new")}>
            <b>{summary.newCount}</b>
            <span>unread conversations</span>
          </button>
          <button type="button" className={styles.stat} onClick={() => setTab("waiting_customer")}>
            <b>{summary.waitingCustomer}</b>
            <span>waiting for the customer</span>
          </button>
          <button type="button" className={styles.stat} onClick={() => setTab("all")}>
            <b>{summary.rescued}</b>
            <span>rescued from Junk</span>
          </button>
          <button type="button" className={styles.stat} onClick={() => setTab("spam")}>
            <b>{summary.spam}</b>
            <span>spam filtered (30 days)</span>
          </button>
        </div>

        <div className={styles.tabs} role="tablist">
          {TABS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={filters.tab === value && !filters.query}
              className={`${styles.tab} ${filters.tab === value && !filters.query ? styles.tabOn : ""}`}
              onClick={() => setTab(value)}
            >
              {label}
              {value !== "accounts" && <span className={styles.count}>{counts[value]}</span>}
            </button>
          ))}
        </div>

        {filters.tab === "accounts" && !filters.query ? (
          <JunkAccounts />
        ) : (
          <>
            <div className={styles.row}>
              <input
                className={`${styles.input} ${styles.search}`}
                placeholder="Search: name, email, order #, text"
                aria-label="Search tickets"
                value={filters.query}
                onChange={event => update({ query: event.target.value })}
              />
              {filters.query && (
                <Button
                  variant="tertiary"
                  onClick={() => update({ query: "" })}
                  icon={<X size={16} />}
                >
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
              <select
                className={styles.select}
                aria-label="Channel"
                value={filters.channel}
                onChange={event => update({ channel: event.target.value })}
              >
                <option value="">All channels</option>
                <option value="email">Email</option>
                <option value="chat">Chatwoot</option>
                <option value="hermes">Answered by Hermes</option>
              </select>
              <select
                className={styles.select}
                aria-label="Sort"
                value={filters.sort}
                onChange={event => update({ sort: event.target.value as Filters["sort"] })}
              >
                <option value="wait">Longest wait first</option>
                <option value="newest">Latest message first</option>
              </select>
              <span className={styles.spacer} />
              {board && (
                <span className={styles.hint}>
                  {shown.length} of {tickets.length}
                  {filters.query ? " · searching every status" : ""}
                </span>
              )}
            </div>

            {!board && !error ? (
              <Skeleton />
            ) : shown.length === 0 ? (
              <div className={styles.empty}>
                {filters.tab === "reply" && !filters.query
                  ? "Everyone has an answer. Nothing waits for you."
                  : "Nothing here."}
              </div>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Last activity</th>
                      <th>Unanswered for</th>
                      <th>Status</th>
                      <th>Customer</th>
                      <th>Shop · channel</th>
                      <th>Subject · last message</th>
                      <th>Order</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map(ticket => (
                      <TicketTableRow
                        key={ticket.id}
                        ticket={ticket}
                        now={now}
                        onOpen={id => navigate(customerSupportTicketUrl(id))}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
      {promptOpen && <PromptDialog onClose={() => setPromptOpen(false)} />}
    </>
  );
};
