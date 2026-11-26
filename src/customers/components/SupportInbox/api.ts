import { createFetch } from "@dashboard/legacy-sdk";

/* Customers → Support inbox: price-stocker order-ops API (webpanel/support_api.py). */
const ORDER_OPS_API = "https://api.ruslibrary.com/order-ops/api";
const authenticatedFetch = createFetch({ refreshOnUnauthorized: false });

export type TicketStatus = "new" | "waiting_us" | "waiting_customer" | "resolved" | "spam";
export type Shop = "ghw" | "rus";
export type Kind = "customer" | "partner" | "spam" | "unknown";
export type Engine = "terra" | "hermes";
/** Drafts written before 13.11 may still say "luna". */
export type DraftEngine = Engine | "luna" | "manual";
export type ReplyChannel = "email" | "chat";

export const SHOP_NAMES: Record<Shop, string> = { ghw: "GlobalHealingWeb", rus: "RusLibrary" };
export const SHOP_SENDERS: Record<Shop, string> = {
  ghw: "info@globalhealingweb.com",
  rus: "info@ruslibrary.com",
};

export interface TrackingLink {
  number: string;
  url: string | null;
}

export interface Procurement {
  status: string;
  label: string;
}

export interface Box {
  id: number;
  status: string;
  label: string;
  route: string;
  shippedAt: string | null;
}

export interface OrderBrief {
  number: number;
  id: string;
  payment: string;
  fulfilment: string;
  total: number;
  currency: string;
  items: Array<{ name: string; qty: number; image: string | null }>;
  moreItems: number;
  tracking: TrackingLink | null;
  procurement: Procurement | null;
  route: string | null;
  box: Box | null;
  store: string;
}

export interface TicketRow {
  id: number;
  store: Shop;
  status: TicketStatus;
  kind: Kind;
  kindReason: string;
  kindBy: string;
  email: string;
  name: string;
  anonymous: boolean;
  channels: string[];
  subject: string;
  snippet: string;
  lastAt: number | null;
  lastBy: string | null;
  waitingSince: number | null;
  waitingSeconds: number | null;
  thanksOnly: boolean;
  junkRescued: boolean;
  orderNumbers: number[];
  openedAt: number | null;
  order: OrderBrief | null;
}

export interface Board {
  tickets: TicketRow[];
  counts: Partial<Record<TicketStatus, number>>;
  sync: { at: number | null; errors: string[] };
  now: number;
}

export interface Message {
  key: string;
  channel: ReplyChannel;
  direction: "in" | "out";
  at: number;
  sentBy: string;
  mailbox: string;
  subject: string;
  fromName: string;
  fromEmail: string;
  conversationId: number | null;
  text: string;
  full: string | null;
  attachments?: Array<{ name: string; type: string; size?: number; url?: string; thumb?: string; file?: string }>;
}

export interface OrderLine {
  name: string;
  variant: string;
  qty: number;
  sku: string;
  image: string | null;
}

export interface OrderFull {
  number: number;
  id: string;
  createdAt: string | null;
  status: string;
  payment: string;
  total: number;
  currency: string;
  store: string;
  country: string;
  city: string;
  email: string;
  customerNote: string;
  lines: OrderLine[];
  tracking: TrackingLink[];
  procurement: Procurement | null;
  route: { code: string; name: string } | null;
  box: Box | null;
  fulfilment: string;
}

export type DraftStatus = "pending" | "ready" | "failed" | "edited" | "sent" | "discarded";

export interface Draft {
  id: number;
  ticketId: number;
  engine: DraftEngine;
  status: DraftStatus;
  channel: ReplyChannel | null;
  subject: string;
  body: string;
  ownerNote: string;
  instruction: string;
  baseBody: string;
  suggestStatus: string | null;
  error: string | null;
  by: string | null;
  createdAt: number | null;
  updatedAt: number | null;
}

export interface SendRow {
  id: number;
  channel: ReplyChannel;
  recipient: string;
  subject: string | null;
  status: "sending" | "sent" | "failed" | "unknown";
  error: string | null;
  by: string;
  at: number | null;
  finishedAt: number | null;
}

export interface EventRow {
  kind: string;
  detail: Record<string, unknown> | null;
  by: string | null;
  at: number | null;
}

export interface HermesDraft {
  id: string;
  channel: ReplyChannel;
  subject: string;
  body: string;
  createdAt: number;
  expiresAt: number;
}

export interface TicketView {
  ticket: TicketRow & {
    manualStatus: string | null;
    orderManual: number | null;
    primaryOrder: number | null;
    mailStores: string[];
  };
  messages: Message[];
  orders: OrderFull[];
  replyOptions: {
    email: { to: string; from: string; subject: string } | null;
    chats: Array<{ conversationId: number; url: string }>;
    preferred?: ReplyChannel;
  };
  drafts: Draft[];
  sends: SendRow[];
  events: EventRow[];
  hermesDrafts: HermesDraft[];
}

export type SendStatus = "sent" | "already_sent" | "failed" | "unknown" | "in_progress";

export interface SendResult extends TicketView {
  send: { status: SendStatus; sendId?: number; error?: string | null };
}

export interface PromptInfo {
  store: Shop;
  prompt: string;
  custom: boolean;
  default: string;
  versions: Array<{ id: number; by: string | null; at: number | null; length: number }>;
}

export interface JunkAccount {
  id: string;
  email: string;
  reason: string;
  orders: number;
  joinedAt: string | null;
  test: boolean;
}

export class ApiError extends Error {
  status: number;

  payload: Record<string, unknown>;

  constructor(message: string, status: number, payload: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

const call = async <T>(path: string, body: unknown = {}): Promise<T> => {
  const response = await authenticatedFetch(`${ORDER_OPS_API}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown> & {
    error?: string;
  };

  if (!response.ok) {
    throw new ApiError(payload.error || `Request failed with ${response.status}`, response.status, payload);
  }

  return payload as T;
};

export const fetchBoard = (): Promise<Board> => call<Board>("support-board");

export const fetchCounts = (): Promise<{ counts: Partial<Record<TicketStatus, number>>; syncedAt?: number | null }> =>
  call("support-counts");

export const fetchTicket = (id: number, refresh = false): Promise<TicketView> =>
  call<TicketView>("support-ticket", { id, refresh });

export type ManualStatus = "resolved" | "waiting_customer" | "open" | "spam" | "not_spam";

export const setStatus = (id: number, status: ManualStatus): Promise<TicketView> =>
  call<TicketView>("support-status", { id, status });

export const linkOrder = (id: number, orderNumber: number | null): Promise<TicketView> =>
  call<TicketView>("support-link-order", { id, orderNumber });

export const startDraft = async (
  id: number,
  engine: Engine,
  channel: ReplyChannel,
  instruction = "",
  baseBody = "",
): Promise<Draft> =>
  (await call<{ draft: Draft }>("support-draft", { id, engine, channel, instruction, baseBody })).draft;

export const getDraft = async (draftId: number): Promise<Draft> =>
  (await call<{ draft: Draft }>("support-draft-get", { draftId })).draft;

export const saveDraft = async (
  id: number,
  draftId: number | null,
  channel: ReplyChannel,
  subject: string,
  body: string,
): Promise<Draft> =>
  (await call<{ draft: Draft }>("support-draft-save", { id, draftId, channel, subject, body })).draft;

export const discardDraft = (draftId: number): Promise<unknown> =>
  call("support-draft-discard", { draftId });

export const sendReply = async (args: {
  id: number;
  channel: ReplyChannel;
  subject: string;
  body: string;
  conversationId: number | null;
  draftId: number | null;
  sendKey: string;
  attachments?: Array<{ filename: string; contentBase64: string }>;
}): Promise<SendResult> => {
  try {
    return await call<SendResult>("support-send", args);
  } catch (error) {
    // 409 / 502 still carry the send's outcome and the fresh ticket.
    if (error instanceof ApiError && error.payload && "send" in error.payload) {
      return error.payload as unknown as SendResult;
    }

    throw error;
  }
};

export const fetchPrompt = (store: Shop): Promise<PromptInfo> => call<PromptInfo>("support-prompt", { store });

export const savePrompt = (store: Shop, body: string): Promise<PromptInfo> =>
  call<PromptInfo>("support-prompt", { store, body });

export const restorePrompt = (store: Shop, restoreId: number): Promise<PromptInfo> =>
  call<PromptInfo>("support-prompt", { store, restoreId });

export const fetchJunkAccounts = async (): Promise<JunkAccount[]> =>
  (await call<{ accounts: JunkAccount[] }>("support-accounts")).accounts;

export const syncNow = (): Promise<{ started: boolean; previousAt?: number | null }> => call("support-sync");

/** One customer image or PDF of a received email (the bytes, as a blob for an object URL). */
export const fetchAttachment = async (key: string, file: string): Promise<Blob> => {
  const response = await authenticatedFetch(`${ORDER_OPS_API}/support-attachment`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key, file }),
  });

  if (!response.ok) {
    throw new ApiError(`Attachment request failed with ${response.status}`, response.status, {});
  }

  return response.blob();
};
