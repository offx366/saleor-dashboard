import { TopNav } from "@dashboard/components/AppLayout/TopNav";
import { orderUrl } from "@dashboard/orders/urls";
import { Button, Skeleton } from "@saleor/macaw-ui-next";
import { Check, ExternalLink, ImagePlus, Paperclip, Send, Sparkles, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { customerSupportUrl } from "../../urls";
import {
  discardDraft,
  type Draft,
  type Engine,
  fetchAttachment,
  fetchTicket,
  getDraft,
  linkOrder,
  type ManualStatus,
  type Message,
  type OrderFull,
  type ReplyChannel,
  saveDraft,
  sendReply,
  setStatus,
  SHOP_NAMES,
  startDraft,
  type TicketView,
} from "./api";
import { addImages, formatBytes, imagesFromTransfer, MAX_IMAGES, type ReplyImage, toAttachments } from "./images";
import styles from "./SupportInbox.module.css";
import {
  CHANNEL_LABELS,
  displayName,
  formatAt,
  formatWait,
  liveWait,
  newSendKey,
  PAYMENT_LABELS,
  STATUS_LABELS,
  waitTone,
} from "./utils";

const ENGINE_KEY = "support-inbox-engine";
const ENGINE_NAMES: Record<Engine | "luna" | "manual", string> = {
  terra: "GPT-6.1 Terra",
  luna: "GPT-6.1 Terra",
  hermes: "Hermes",
  manual: "You",
};
const SENT_BY: Record<string, string> = { you: "you", hermes: "Hermes", support: "support", bot: "bot" };
const POLL_MS = 2000;
const POLL_LIMIT = 150;
const EVENT_LABELS: Record<string, string> = {
  opened: "opened",
  marked: "marked",
  sent: "reply sent",
  send_failed: "send failed",
  send_unknown: "send outcome unknown",
  draft_requested: "draft requested",
  draft_ready: "draft ready",
  draft_failed: "draft failed",
  order_linked: "order linked",
  classified: "classified",
  status: "status",
};

type Notice = { tone: "ok" | "error" | "warn"; text: string } | null;

/** One click: the AI writes the reply this way (the owner can also type any instruction, in any language). */
export const QUICK_INSTRUCTIONS: Array<{ label: string; text: string }> = [
  { label: "Order shipped", text: "Tell the customer the order has been shipped; give the tracking number and link if the data has one." },
  { label: "Sorry for the delay", text: "Apologise for the delay, explain the reason simply and say what happens next." },
  { label: "Ask for a photo", text: "Ask for photos of what the customer received: the item, its label and the parcel." },
  { label: "Confirm the address", text: "Ask the customer to confirm the full delivery address with apartment number and phone." },
  { label: "Offer a refund", text: "Offer a full refund for the order as one of the options." },
  { label: "Shorter, warmer", text: "Make the reply shorter and warmer." },
];

const savedEngine = (): Engine => {
  try {
    return window.localStorage.getItem(ENGINE_KEY) === "hermes" ? "hermes" : "terra";
  } catch {
    return "terra";
  }
};

/* ---------- conversation */

const VIEWABLE = ["image/jpeg", "image/png", "image/webp", "image/gif"];

/** A customer's image or PDF from an email: fetched with the staff token, shown from an object URL. */
const EmailAttachment = ({ messageKey, file }: { messageKey: string; file: NonNullable<Message["attachments"]>[number] }) => {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(
    function loadTheAttachment() {
      let alive = true;
      let objectUrl: string | null = null;

      fetchAttachment(messageKey, file.file ?? "")
        .then(blob => {
          objectUrl = URL.createObjectURL(blob);

          if (alive) {
            setUrl(objectUrl);
          }
        })
        .catch(() => alive && setFailed(true));

      return () => {
        alive = false;

        if (objectUrl) {
          URL.revokeObjectURL(objectUrl);
        }
      };
    },
    [messageKey, file.file],
  );

  const label = `${file.name}${file.size ? ` · ${formatBytes(file.size)}` : ""}`;

  if (failed) {
    return <span className={styles.tag}>{label} (not available)</span>;
  }

  if (!url) {
    return <span className={styles.attachThumbLoading} title={label} />;
  }

  if (VIEWABLE.includes(file.type)) {
    return (
      <a href={url} target="_blank" rel="noreferrer" title={`${label} · open full size`}>
        <img className={styles.attachThumb} src={url} alt={file.name} />
      </a>
    );
  }

  return (
    <a className={styles.tag} href={url} target="_blank" rel="noreferrer" download={file.name}>
      <Paperclip size={11} /> {label}
    </a>
  );
};

const MessageBubble = ({ message, name, showSubject }: { message: Message; name: string; showSubject: boolean }) => {
  const [full, setFull] = useState(false);
  const out = message.direction === "out";

  return (
    <>
      {showSubject && message.subject && <div className={styles.threadSubject}>✉ {message.subject}</div>}
      <div className={`${styles.msg} ${out ? styles.msgOut : styles.msgIn}`} data-test-id="support-message">
        <div className={styles.msgMeta}>
          <b>{out ? `Us · ${SENT_BY[message.sentBy] ?? message.sentBy}` : message.fromName || name}</b>
          <span>{CHANNEL_LABELS[message.channel] ?? message.channel}</span>
          {message.mailbox === "Junk" && <span className={`${styles.tag} ${styles.tagWarn}`}>was in Junk</span>}
          {message.sentBy === "hermes" && <span className={`${styles.tag} ${styles.tagAccent}`}>Hermes</span>}
          <span>{formatAt(message.at)}</span>
        </div>
        <div className={styles.msgText}>{full && message.full ? message.full : message.text}</div>
        {!!message.attachments?.length && (
          <div className={styles.attachRow}>
            {message.attachments.map((file, index) =>
              file.file ? (
                <EmailAttachment key={file.file} messageKey={message.key} file={file} />
              ) : file.url ? (
                <a key={index} href={file.url} target="_blank" rel="noreferrer" title={file.name}>
                  <img className={styles.attachThumb} src={file.thumb || file.url} alt={file.name} />
                </a>
              ) : (
                <span key={index} className={styles.tag}>
                  <Paperclip size={11} /> {file.name}
                  {file.size ? ` · ${formatBytes(file.size)}` : ""}
                </span>
              ),
            )}
          </div>
        )}
        {message.full && (
          <button type="button" className={styles.linkButton} onClick={() => setFull(value => !value)}>
            {full ? "Hide the quoted history" : "Show the whole email"}
          </button>
        )}
      </div>
    </>
  );
};

/* ---------- side cards */

const OrderCard = ({ order, primary }: { order: OrderFull; primary: boolean }): JSX.Element => {
  const [open, setOpen] = useState(primary);

  return (
    <section className={`${styles.panel} ${styles.card}`} data-test-id="support-order-card">
      <div className={styles.cardHead}>
        <h3 className={styles.cardTitle}>
          <button type="button" className={styles.linkButton} style={{ fontSize: 14 }} onClick={() => setOpen(!open)}>
            Order #{order.number}
          </button>{" "}
          {primary && <span className={`${styles.tag} ${styles.tagAccent}`}>this ticket</span>}
        </h3>
        <Link to={orderUrl(order.id)} target="_blank" rel="noreferrer" className={styles.hint}>
          Open <ExternalLink size={12} />
        </Link>
      </div>
      <div className={styles.sub}>
        {order.createdAt?.slice(0, 10)} · ${order.total} · {PAYMENT_LABELS[order.payment] ?? order.payment} ·{" "}
        {order.fulfilment}
      </div>
      {open && (
        <>
          <dl className={styles.kv}>
            <dt>Ships to</dt>
            <dd>{[order.city, order.country].filter(Boolean).join(", ") || "—"}</dd>
            <dt>Tracking</dt>
            <dd>
              {order.tracking.length
                ? order.tracking.map(track =>
                    track.url ? (
                      <a key={track.number} href={track.url} target="_blank" rel="noreferrer" className={styles.mono}>
                        {track.number}
                      </a>
                    ) : (
                      <span key={track.number} className={styles.mono}>
                        {track.number}
                      </span>
                    ),
                  )
                : "—"}
            </dd>
            <dt>Buying</dt>
            <dd className={order.procurement?.status === "problem" ? styles.problem : ""}>
              {order.procurement?.label ?? "—"}
            </dd>
            <dt>US route</dt>
            <dd>{order.route?.name ?? "—"}</dd>
            {order.box && (
              <>
                <dt>Box</dt>
                <dd>
                  #{order.box.id} · {order.box.label}
                </dd>
              </>
            )}
            {order.customerNote && (
              <>
                <dt>Note</dt>
                <dd>{order.customerNote}</dd>
              </>
            )}
          </dl>
          {order.lines.map(line => (
            <div key={`${line.sku}-${line.name}`} className={styles.lineRow}>
              {line.image ? <img className={styles.thumb} src={line.image} alt="" /> : <span className={styles.thumb} />}
              <span>
                {line.name}
                {line.variant && line.variant !== line.sku ? ` · ${line.variant}` : ""} ×{line.qty}
              </span>
            </div>
          ))}
        </>
      )}
    </section>
  );
};

const LinkOrder = ({ view, busy, onLink }: { view: TicketView; busy: boolean; onLink: (n: number | null) => void }) => {
  const [value, setValue] = useState("");
  const number = Number(value.replace(/[^\d]/g, ""));

  return (
    <div className={styles.row}>
      <input
        className={styles.input}
        style={{ width: 120 }}
        placeholder="Order #"
        aria-label="Order number to link"
        value={value}
        onChange={event => setValue(event.target.value)}
      />
      <Button variant="secondary" size="small" disabled={busy || !number} onClick={() => onLink(number)}>
        Link
      </Button>
      {view.ticket.orderManual !== null && (
        <Button variant="tertiary" size="small" disabled={busy} onClick={() => onLink(null)}>
          Automatic
        </Button>
      )}
    </div>
  );
};

/* ---------- page */

export const TicketPage = ({ id }: { id: number }): JSX.Element => {
  const [view, setView] = useState<TicketView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const [channel, setChannel] = useState<ReplyChannel>("email");
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [undoBody, setUndoBody] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [engine, setEngine] = useState<Engine>(savedEngine);
  const [instruction, setInstruction] = useState("");
  const [rewrite, setRewrite] = useState(true);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [sendKey, setSendKey] = useState<string | null>(null);
  const [images, setImagesState] = useState<ReplyImage[]>([]);
  const imagesRef = useRef<ReplyImage[]>([]);
  const setImages = (next: ReplyImage[] | ((current: ReplyImage[]) => ReplyImage[])): void => {
    const value = typeof next === "function" ? next(imagesRef.current) : next;

    imagesRef.current = value;
    setImagesState(value);
  };
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [sending, setSending] = useState(false);
  const initialised = useRef(false);
  const editVersion = useRef(0);
  const pollTimer = useRef<number | null>(null);

  const now = Math.floor(Date.now() / 1000);

  const apply = useCallback((next: TicketView) => {
    setView(next);

    if (initialised.current) {
      return;
    }

    initialised.current = true;

    const chats = next.replyOptions.chats;

    setChannel(next.replyOptions.preferred ?? (next.replyOptions.email ? "email" : "chat"));
    setConversationId(chats.length ? chats[chats.length - 1].conversationId : null);
    setSubject(next.replyOptions.email?.subject ?? "");

    const open = next.drafts.find(item => ["pending", "ready", "edited"].includes(item.status));

    if (open) {
      setDraft(open);

      if (open.status !== "pending") {
        setBody(open.body);
        setSubject(current => open.subject || current);
        setChannel(open.channel ?? (next.replyOptions.email ? "email" : "chat"));
      }
    }
  }, []);

  useEffect(function loadTheTicketThenRefreshIt() {
    let alive = true;

    initialised.current = false;
    setView(null);
    fetchTicket(id, false)
      .then(result => {
        if (!alive) {
          return;
        }

        apply(result);
        setRefreshing(true);

        return fetchTicket(id, true).then(fresh => alive && setView(fresh));
      })
      .catch(reason => alive && setError(reason instanceof Error ? reason.message : String(reason)))
      .finally(() => alive && setRefreshing(false));

    return () => {
      alive = false;
    };
  }, [id, apply]);

  // Poll a draft that Terra/Hermes is still writing.
  useEffect(function pollTheDraftWhileItIsWritten() {
    if (!draft || draft.status !== "pending") {
      return;
    }

    let polls = 0;
    const version = editVersion.current;
    const tick = (): void => {
      polls += 1;
      getDraft(draft.id)
        .then(next => {
          if (next.status === "pending" && polls < POLL_LIMIT) {
            pollTimer.current = window.setTimeout(tick, POLL_MS);

            return;
          }

          setDraft(next);

          if (next.status === "ready") {
            if (editVersion.current === version) {
              setUndoBody(body.trim() ? body : null);
              setBody(next.body);

              if (next.subject) {
                setSubject(next.subject);
              }
            }
          } else if (next.status === "failed") {
            setNotice({ tone: "error", text: `${ENGINE_NAMES[next.engine]} could not write a draft: ${next.error}` });
          } else if (next.status === "pending") {
            setNotice({ tone: "warn", text: "The draft is taking unusually long. Try again or write it yourself." });
          }
        })
        .catch(() => {
          pollTimer.current = window.setTimeout(tick, POLL_MS * 2);
        });
    };

    pollTimer.current = window.setTimeout(tick, POLL_MS);

    return () => {
      if (pollTimer.current) {
        window.clearTimeout(pollTimer.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.id, draft?.status]);

  // Autosave what the owner types (never sends anything).
  useEffect(function autosaveTheOwnersText() {
    if (!view || !initialised.current || editVersion.current === 0) {
      return;
    }

    const timer = window.setTimeout(() => {
      if (!body.trim()) {
        return;
      }

      saveDraft(id, draft && draft.status !== "pending" ? draft.id : null, channel, subject, body)
        .then(saved => {
          setDraft(saved);
          setSavedAt(Math.floor(Date.now() / 1000));
        })
        .catch(() => setSavedAt(null));
    }, 900);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [body, subject, channel]);

  const ticket = view?.ticket;
  const name = ticket ? displayName(ticket) : "";
  const wait = ticket ? liveWait(ticket, now) : null;
  const recipient =
    channel === "email" ? view?.replyOptions.email?.to ?? "" : conversationId ? `Chatwoot chat #${conversationId}` : "";
  const sender = ticket ? (channel === "email" ? view?.replyOptions.email?.from : "the website chat") : "";

  const act = async (action: () => Promise<TicketView>, done: string): Promise<void> => {
    setBusy(true);
    setNotice(null);

    try {
      setView(await action());
      setNotice({ tone: "ok", text: done });
    } catch (reason) {
      setNotice({ tone: "error", text: reason instanceof Error ? reason.message : String(reason) });
    } finally {
      setBusy(false);
    }
  };

  const mark = (status: ManualStatus, done: string): Promise<void> => act(() => setStatus(id, status), done);

  const generate = async (text: string = instruction): Promise<void> => {
    setNotice(null);

    try {
      window.localStorage.setItem(ENGINE_KEY, engine);
    } catch {
      // per-browser convenience
    }

    try {
      const base = rewrite && body.trim() ? body : "";

      editVersion.current = 0;
      setDraft(await startDraft(id, engine, channel, text.trim(), base));
    } catch (reason) {
      setNotice({ tone: "error", text: reason instanceof Error ? reason.message : String(reason) });
    }
  };

  const edit = (setter: (value: string) => void) => (value: string) => {
    editVersion.current += 1;
    setter(value);
  };

  const attach = async (files: File[]): Promise<void> => {
    if (!files.length) {
      return;
    }

    // Read the latest list (two quick pastes must not overwrite each other).
    const result = await addImages(imagesRef.current, files);

    imagesRef.current = result.images;
    setImages(result.images);

    if (result.refused.length) {
      setNotice({ tone: "warn", text: `Not attached: ${result.refused.join("; ")}` });
    }
  };

  const send = async (): Promise<void> => {
    if (!sendKey || !view) {
      return;
    }

    setSending(true);
    setNotice(null);

    try {
      const result = await sendReply({
        id,
        channel,
        subject,
        body,
        conversationId: channel === "chat" ? conversationId : null,
        draftId: draft && draft.status !== "pending" ? draft.id : null,
        sendKey,
        attachments: images.length ? toAttachments(images) : undefined,
      });

      if (result.ticket) {
        setView(result);
      }

      const status = result.send.status;

      if (status === "sent") {
        setNotice({
          tone: "ok",
          text: `Sent to ${recipient}${images.length ? ` with ${images.length} image(s)` : ""}. The ticket now waits for the customer.`,
        });
        setBody("");
        setImages([]);
        setUndoBody(null);
        setDraft(null);
        editVersion.current = 0;
      } else if (status === "already_sent") {
        setNotice({ tone: "warn", text: "This exact reply was already sent a moment ago, so it was not sent again." });
      } else if (status === "unknown") {
        setNotice({
          tone: "warn",
          text: "The mail service did not answer in time: the reply may or may not have left. Check the Sent folder before sending again.",
        });
      } else if (status === "in_progress") {
        setNotice({ tone: "warn", text: "This reply is still being sent. Refresh in a minute." });
      } else {
        setNotice({ tone: "error", text: `Not sent: ${result.send.error ?? "unknown error"}. Your text is kept.` });
      }
    } catch (reason) {
      setNotice({ tone: "error", text: `Not sent: ${reason instanceof Error ? reason.message : String(reason)}` });
    } finally {
      setSending(false);
      setSendKey(null);
    }
  };

  const messages = useMemo(() => view?.messages ?? [], [view]);
  const subjectsShown = useMemo(() => {
    const flags: boolean[] = [];
    let last = "";

    messages.forEach(message => {
      const show = message.channel === "email" && !!message.subject && message.subject !== last;

      flags.push(show);

      if (message.channel === "email" && message.subject) {
        last = message.subject;
      }
    });

    return flags;
  }, [messages]);

  if (error) {
    return (
      <>
        <TopNav href={customerSupportUrl()} title="Support inbox" />
        <div className={styles.page}>
          <div className={styles.error}>Could not open the ticket: {error}</div>
        </div>
      </>
    );
  }

  if (!view || !ticket) {
    return (
      <>
        <TopNav href={customerSupportUrl()} title="Support inbox" />
        <div className={styles.page}>
          <Skeleton />
        </div>
      </>
    );
  }

  const pending = draft?.status === "pending";
  const canEmail = !!view.replyOptions.email;
  const canChat = view.replyOptions.chats.length > 0;
  const statusActions: Array<[ManualStatus, string, string]> =
    ticket.status === "spam"
      ? [["not_spam", "Not spam", "Back in the queue; this sender is no longer filtered"]]
      : [
          ...(ticket.status !== "waiting_customer"
            ? ([["waiting_customer", "Waiting customer", "Marked as waiting for the customer"]] as Array<
                [ManualStatus, string, string]
              >)
            : []),
          ...(ticket.status !== "resolved"
            ? ([["resolved", "Resolved", "Resolved. A new message from the customer reopens it."]] as Array<
                [ManualStatus, string, string]
              >)
            : ([["open", "Reopen", "Reopened"]] as Array<[ManualStatus, string, string]>)),
          ["spam", "Spam", "Moved to Spam; this sender's next emails go there too"],
        ];

  return (
    <>
      <TopNav
        href={customerSupportUrl()}
        title={name}
        subtitle={`${SHOP_NAMES[ticket.store]} · ${ticket.email || "website visitor without an email"}`}
      >
        <div className={styles.row}>
          {statusActions.map(([status, label, done]) => (
            <Button
              key={status}
              variant={status === "resolved" ? "primary" : "secondary"}
              disabled={busy}
              onClick={() => void mark(status, done)}
              icon={status === "resolved" ? <Check size={16} /> : undefined}
            >
              {label}
            </Button>
          ))}
        </div>
      </TopNav>
      <div className={styles.page}>
        <div className={styles.row}>
          <span className={`${styles.chip} ${styles[`st_${ticket.status}`]}`}>{STATUS_LABELS[ticket.status]}</span>
          {wait !== null && (
            <span className={`${styles.wait} ${waitTone(wait) === "critical" ? styles.waitCritical : waitTone(wait) === "warning" ? styles.waitWarning : ""}`}>
              waiting {formatWait(wait)}
            </span>
          )}
          {ticket.kind === "partner" && <span className={`${styles.tag} ${styles.tagAccent}`}>Partner</span>}
          {ticket.kindReason && <span className={styles.hint}>{ticket.kindReason}</span>}
          <span className={styles.spacer} />
          {refreshing && <span className={styles.hint}>Checking mail and chat for anything new…</span>}
        </div>
        {notice && (
          <div className={notice.tone === "ok" ? styles.ok : notice.tone === "warn" ? styles.warnBox : styles.error}>
            {notice.text}
          </div>
        )}
        {ticket.thanksOnly && ticket.status !== "resolved" && (
          <div className={styles.aiNote}>
            <b>The last message is only a thank-you.</b>
            <div className={styles.row}>
              <span>Nothing is left to answer?</span>
              <Button variant="secondary" size="small" disabled={busy} onClick={() => void mark("resolved", "Resolved")}>
                Mark resolved
              </Button>
            </div>
          </div>
        )}

        <div className={styles.ticket}>
          <section className={styles.panel}>
            <div className={styles.panelHead}>
              <div>
                <h2 className={styles.panelTitle}>{ticket.subject || "Conversation"}</h2>
                <div className={styles.sub}>
                  {messages.length} message(s) · {ticket.channels.map(c => CHANNEL_LABELS[c] ?? c).join(", ")}
                </div>
              </div>
              <div className={styles.row}>
                {view.replyOptions.chats.map(chat => (
                  <a key={chat.conversationId} href={chat.url} target="_blank" rel="noreferrer" className={styles.hint}>
                    Chatwoot #{chat.conversationId} <ExternalLink size={12} />
                  </a>
                ))}
              </div>
            </div>
            <div className={styles.thread}>
              {messages.length === 0 ? (
                <div className={styles.empty}>No messages yet.</div>
              ) : (
                messages.map((message, index) => (
                  <MessageBubble key={message.key} message={message} name={name} showSubject={subjectsShown[index]} />
                ))
              )}
            </div>

            <div
              className={`${styles.composer} ${dragging ? styles.dropping : ""}`}
              onDragOver={event => {
                if (Array.from(event.dataTransfer?.types ?? []).includes("Files")) {
                  event.preventDefault();
                  setDragging(true);
                }
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={event => {
                setDragging(false);

                const files = Array.from(event.dataTransfer?.files ?? []);

                if (files.length) {
                  event.preventDefault();
                  void attach(files);
                }
              }}
              onPaste={event => {
                // Ctrl+V of a screenshot or a copied image anywhere in the reply area (text, subject, instruction).
                const files = imagesFromTransfer(event.clipboardData);

                if (files.length) {
                  event.preventDefault();
                  void attach(files);
                }
              }}
            >
              <div className={styles.instructionRow}>
                <input
                  className={`${styles.input} ${styles.instruction}`}
                  aria-label="What should the reply say"
                  placeholder="What should the reply say? e.g. «заказ отправлен, трек будет завтра» — any language, then Enter"
                  maxLength={2000}
                  value={instruction}
                  disabled={pending}
                  onChange={event => setInstruction(event.target.value)}
                  onKeyDown={event => {
                    if (event.key === "Enter" && !pending && !sending) {
                      event.preventDefault();
                      void generate();
                    }
                  }}
                />
                {instruction && !pending && (
                  <Button variant="tertiary" size="small" onClick={() => setInstruction("")} icon={<X size={14} />} aria-label="Clear the instruction" />
                )}
              </div>
              <div className={styles.row}>
                {QUICK_INSTRUCTIONS.map(item => (
                  <button
                    key={item.label}
                    type="button"
                    className={styles.quick}
                    disabled={pending || sending}
                    title={item.text}
                    onClick={() => {
                      setInstruction(item.text);
                      void generate(item.text);
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className={styles.row}>
                <Button variant="secondary" disabled={pending || sending} onClick={() => void generate()} icon={<Sparkles size={16} />}>
                  {pending ? `${ENGINE_NAMES[draft?.engine ?? engine]} is writing…` : body.trim() ? "Generate again" : "Generate reply"}
                </Button>
                <select
                  className={styles.select}
                  aria-label="Who writes the draft"
                  value={engine}
                  disabled={pending}
                  onChange={event => setEngine(event.target.value as Engine)}
                >
                  <option value="terra">GPT-6.1 Terra · xhigh, the best answers</option>
                  <option value="hermes">Hermes · knows the shop, searches the web</option>
                </select>
                {body.trim() && !pending && (
                  <label className={styles.hint} style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                    <input type="checkbox" checked={rewrite} onChange={event => setRewrite(event.target.checked)} />
                    rewrite the text in the box
                  </label>
                )}
                {undoBody !== null && (
                  <Button variant="tertiary" size="small" onClick={() => { setBody(undoBody); setUndoBody(null); }} icon={<Undo2 size={14} />}>
                    Back to my text
                  </Button>
                )}
                <span className={styles.spacer} />
                <select
                  className={styles.select}
                  aria-label="Reply through"
                  value={channel === "chat" ? `chat:${conversationId}` : "email"}
                  onChange={event => {
                    const value = event.target.value;

                    if (value === "email") {
                      setChannel("email");
                    } else {
                      setChannel("chat");
                      setConversationId(Number(value.split(":")[1]));
                    }
                  }}
                >
                  {canEmail && <option value="email">Email from {view.replyOptions.email?.from}</option>}
                  {view.replyOptions.chats.map(chat => (
                    <option key={chat.conversationId} value={`chat:${chat.conversationId}`}>
                      Chatwoot chat #{chat.conversationId}
                    </option>
                  ))}
                </select>
              </div>

              {draft && draft.status !== "pending" && draft.ownerNote && draft.engine !== "manual" && (
                <div className={styles.aiNote}>
                  <b>✦ {ENGINE_NAMES[draft.engine]} · for you</b>
                  {draft.instruction && <span className={styles.hint}>By your instruction: «{draft.instruction}»</span>}
                  <span>{draft.ownerNote}</span>
                  {draft.suggestStatus === "resolved" && <span>Suggests closing the ticket after this reply.</span>}
                </div>
              )}
              {view.hermesDrafts.map(item => (
                <div key={item.id} className={styles.aiNote}>
                  <b>Hermes prepared this in Telegram (not sent, waits for your code there)</b>
                  <span className={styles.msgText}>{item.body.slice(0, 400)}{item.body.length > 400 ? "…" : ""}</span>
                  <div>
                    <Button variant="secondary" size="small" onClick={() => { editVersion.current += 1; setUndoBody(body || null); setBody(item.body);

 if (item.subject) { setSubject(item.subject); } }}>
                      Use this text
                    </Button>
                  </div>
                </div>
              ))}

              {channel === "email" && (
                <input
                  className={`${styles.input} ${styles.subjectInput}`}
                  aria-label="Subject"
                  placeholder="Subject"
                  maxLength={200}
                  value={subject}
                  onChange={event => edit(setSubject)(event.target.value)}
                />
              )}
              <textarea
                className={styles.textarea}
                aria-label="Reply"
                placeholder={pending ? "The draft will appear here…" : "Write the reply or press Generate reply"}
                maxLength={10_000}
                value={body}
                disabled={pending}
                onChange={event => edit(setBody)(event.target.value)}
              />
              <div className={styles.row}>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/heic,image/*"
                  multiple
                  hidden
                  aria-label="Attach images"
                  onChange={event => {
                    void attach(Array.from(event.target.files ?? []));
                    event.target.value = "";
                  }}
                />
                <Button
                  variant="tertiary"
                  size="small"
                  disabled={sending || images.length >= MAX_IMAGES}
                  onClick={() => fileInput.current?.click()}
                  icon={<ImagePlus size={15} />}
                >
                  Add images
                </Button>
                <span className={styles.hint}>
                  {images.length ? `${images.length} of ${MAX_IMAGES}` : "or paste (Ctrl+V) / drop them here · up to 5"}
                </span>
                {images.map(image => (
                  <span key={image.id} className={styles.imageChip} title={`${image.name} · ${formatBytes(image.size)}`}>
                    <img src={image.dataUrl} alt={image.name} />
                    <button
                      type="button"
                      aria-label={`Remove ${image.name}`}
                      onClick={() => setImages(current => current.filter(item => item.id !== image.id))}
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>

              {sendKey ? (
                <div className={styles.confirm}>
                  <span>
                    Send to <b>{recipient}</b>
                    {channel === "email" ? (
                      <>
                        {" "}from <b>{sender}</b>
                      </>
                    ) : null}
                    {images.length ? (
                      <>
                        {" "}with <b>{images.length} image(s)</b>
                      </>
                    ) : null}
                    ?
                  </span>
                  <span className={styles.spacer} />
                  <Button variant="secondary" disabled={sending} onClick={() => setSendKey(null)} icon={<X size={16} />}>
                    Cancel
                  </Button>
                  <Button variant="primary" disabled={sending} onClick={() => void send()} icon={<Send size={16} />}>
                    {sending ? "Sending…" : "Send now"}
                  </Button>
                </div>
              ) : (
                <div className={styles.row}>
                  <span className={styles.hint}>
                    {pending
                      ? "Nothing is sent: the draft only lands in this box."
                      : savedAt
                        ? `Draft saved ${formatAt(savedAt)} · the customer gets nothing until you press Send`
                        : "The customer gets nothing until you press Send."}
                  </span>
                  <span className={styles.spacer} />
                  {draft && draft.status !== "pending" && body.trim() && (
                    <Button
                      variant="tertiary"
                      onClick={() => {
                        void discardDraft(draft.id);
                        setDraft(null);
                        setBody("");
                        setUndoBody(null);
                        editVersion.current = 0;
                      }}
                    >
                      Discard
                    </Button>
                  )}
                  <Button
                    variant="primary"
                    disabled={pending || sending || !body.trim() || (channel === "email" ? !canEmail : !canChat)}
                    onClick={() => setSendKey(newSendKey())}
                    icon={<Send size={16} />}
                    data-test-id="support-send"
                  >
                    Send…
                  </Button>
                </div>
              )}
            </div>
          </section>

          <aside className={styles.side}>
            {view.orders.length === 0 ? (
              <section className={`${styles.panel} ${styles.card}`}>
                <h3 className={styles.cardTitle}>No order found</h3>
                <div className={styles.hint}>
                  No orders under this email and no order number in the messages. Link one by hand:
                </div>
                <LinkOrder view={view} busy={busy} onLink={n => void act(() => linkOrder(id, n), "Order linked")} />
              </section>
            ) : (
              <>
                {view.orders.map(order => (
                  <OrderCard key={order.number} order={order} primary={order.number === ticket.order?.number} />
                ))}
                <section className={`${styles.panel} ${styles.card}`}>
                  <div className={styles.hint}>Wrong order? Link the right one:</div>
                  <LinkOrder view={view} busy={busy} onLink={n => void act(() => linkOrder(id, n), n ? `Order #${n} linked` : "Back to automatic")} />
                </section>
              </>
            )}

            <section className={`${styles.panel} ${styles.card}`}>
              <h3 className={styles.cardTitle}>Customer</h3>
              <dl className={styles.kv}>
                <dt>Name</dt>
                <dd>{ticket.name || "—"}</dd>
                <dt>Email</dt>
                <dd>{ticket.email || "not given"}</dd>
                <dt>Shop</dt>
                <dd>{SHOP_NAMES[ticket.store]}</dd>
                <dt>Orders</dt>
                <dd>{ticket.orderNumbers.length ? ticket.orderNumbers.map(n => `#${n}`).join(", ") : "none"}</dd>
                {view.ticket.mailStores.length > 0 && view.ticket.mailStores.some(s => s !== ticket.store) && (
                  <>
                    <dt>Wrote to</dt>
                    <dd>{view.ticket.mailStores.map(s => SHOP_NAMES[s as keyof typeof SHOP_NAMES] ?? s).join(", ")} address</dd>
                  </>
                )}
              </dl>
            </section>

            {view.sends.length > 0 && (
              <section className={`${styles.panel} ${styles.card}`}>
                <h3 className={styles.cardTitle}>Sent from here</h3>
                <ul className={styles.events}>
                  {view.sends.map(item => (
                    <li key={item.id}>
                      {formatAt(item.at)} · {item.channel} · <b>{item.status}</b> · {item.by}
                      {item.error ? ` · ${item.error}` : ""}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className={`${styles.panel} ${styles.card}`}>
              <h3 className={styles.cardTitle}>History</h3>
              <ul className={styles.events}>
                {view.events.slice(0, 15).map((event, index) => (
                  <li key={index}>
                    {formatAt(event.at)} · {EVENT_LABELS[event.kind] ?? event.kind}
                    {event.detail && "status" in event.detail ? ` ${String(event.detail.status)}` : ""}
                    {event.detail && "to" in event.detail && event.kind === "status" ? ` → ${String(event.detail.to)}` : ""}
                    {event.by && event.by !== "sync" ? ` · ${event.by}` : ""}
                  </li>
                ))}
                {view.events.length === 0 && <li>Nothing yet.</li>}
              </ul>
            </section>
          </aside>
        </div>
      </div>
    </>
  );
};
