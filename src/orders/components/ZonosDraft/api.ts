import { createFetch } from "@dashboard/legacy-sdk";

const fetchStaff = createFetch({ refreshOnUnauthorized: false });
const endpoint = "https://api.ruslibrary.com/order-ops/api";

export interface Party {
  firstName: string;
  lastName: string;
  companyName: string;
  email: string;
  phone: string;
  line1: string;
  line2: string;
  locality: string;
  administrativeAreaCode: string;
  postalCode: string;
  countryCode: string;
}

export interface DraftForm {
  sender: Party;
  recipient: Party;
  tracking: string;
  notes: string;
  items: Array<{ id: string; price: string | null; countryOfOrigin: string }>;
}

export interface Draft {
  source: {
    number: number;
    currency: string;
    status: string;
    fingerprint: string;
    recipient: Party;
    items: Array<{
      id: string;
      sku: string;
      description: string;
      quantity: number;
      sourcePrice: string;
    }>;
  };
  form: DraftForm;
  revision: number;
  sourceChanged: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
}

interface Saved {
  revision: number;
  updatedAt: string;
  updatedBy: string;
}

async function request<T>(path: string, body: unknown): Promise<T> {
  const response = await fetchStaff(`${endpoint}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || `HTTP ${response.status}`);
  }

  return data;
}

export const loadDraft = (orderNumber: number): Promise<Draft> =>
  request("zonos-draft", { orderNumber });

export const saveDraft = (draft: Draft, form: DraftForm): Promise<Saved> =>
  request("zonos-draft-save", {
    orderNumber: draft.source.number,
    revision: draft.revision,
    sourceFingerprint: draft.source.fingerprint,
    form,
  });
