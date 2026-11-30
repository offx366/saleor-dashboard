import { createFetch } from "@dashboard/legacy-sdk";

const ORDER_OPS_API = "https://api.ruslibrary.com/order-ops/api";
const authenticatedFetch = createFetch({ refreshOnUnauthorized: false });

export interface UspsAddress {
  name?: string;
  company?: string;
  street1?: string;
  street2?: string;
  city?: string;
  state?: string;
  zip?: string;
  country?: string;
}

export interface UspsDimsIn {
  length: number;
  width: number;
  height: number;
}

export interface UspsRateOption {
  rateId: string;
  serviceToken: string;
  serviceName: string;
  amount: string;
  currency: string;
  estimatedDays?: number | null;
  durationTerms?: string;
  attributes?: string[];
}

export interface UspsLabelStatus {
  reference?: string | null;
  parcelRef?: string | null;
  filename: string;
  numbers: number[];
  tracking?: string | null;
  amount?: string | null;
  currency?: string | null;
  stage?: string | null;
  createdAt?: string | null;
  service?: string | null;
  alreadyPurchased?: boolean;
  saleorSynced?: boolean;
  pendingPurchase?: boolean;
  eligible?: boolean;
  ineligibleReason?: string | null;
  store?: string;
  defaultWeightG?: number;
  defaultDimsIn?: UspsDimsIn;
  toAddress?: UspsAddress;
  fromAddress?: UspsAddress;
}

export interface UspsRatesResponse {
  reference: string;
  filename: string;
  numbers: number[];
  store: string;
  weightG: number;
  dimsIn: UspsDimsIn;
  toAddress: UspsAddress;
  fromAddress: UspsAddress;
  rates: UspsRateOption[];
  warnings?: string;
}

export interface UspsQuoteParams {
  weightG: number;
  lengthIn: number;
  widthIn: number;
  heightIn: number;
}

export class UspsLabelError extends Error {
  status: number;

  pending: boolean;

  constructor(message: string, status: number, pending = false) {
    super(message);
    this.name = "UspsLabelError";
    this.status = status;
    this.pending = pending;
  }
}

const postJson = async <T>(
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> => {
  const response = await authenticatedFetch(`${ORDER_OPS_API}/shippo-order`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
    pending?: boolean;
  } & T;

  if (!response.ok || payload.error) {
    throw new UspsLabelError(
      payload.error || `Request failed with status ${response.status}`,
      response.status,
      Boolean(payload.pending),
    );
  }

  return payload;
};

export const fetchUspsLabelStatus = (
  orderId: string,
  signal?: AbortSignal,
): Promise<UspsLabelStatus> => postJson<UspsLabelStatus>({ orderId, action: "status" }, signal);

export const syncUspsLabelStatus = (orderId: string): Promise<UspsLabelStatus> =>
  postJson<UspsLabelStatus>({ orderId, action: "sync" });

export const fetchUspsRates = (
  orderId: string,
  params: UspsQuoteParams,
): Promise<UspsRatesResponse> =>
  postJson<UspsRatesResponse>({
    orderId,
    action: "rates",
    weightG: params.weightG,
    lengthIn: params.lengthIn,
    widthIn: params.widthIn,
    heightIn: params.heightIn,
  });

export const buyUspsLabel = (
  orderId: string,
  rateId: string,
  expectedAmount: string,
): Promise<UspsLabelStatus> =>
  postJson<UspsLabelStatus>({
    orderId,
    action: "buy",
    rateId,
    expectedAmount,
  });

const filenameFromHeader = (headerValue: string | null, fallback: string): string => {
  if (!headerValue) {
    return fallback;
  }

  const match = headerValue.match(/filename="([^"]+)"/i);

  return match?.[1] || fallback;
};

export const downloadUspsLabelPdf = async (
  orderId: string,
  fallbackFilename: string,
): Promise<void> => {
  const response = await authenticatedFetch(`${ORDER_OPS_API}/shippo-order`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orderId, action: "download" }),
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as { error?: string };

    throw new UspsLabelError(
      payload.error || `Could not download PDF (${response.status})`,
      response.status,
    );
  }

  const blob = await response.blob();
  const filename = filenameFromHeader(
    response.headers.get("Content-Disposition"),
    fallbackFilename,
  );
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
};
