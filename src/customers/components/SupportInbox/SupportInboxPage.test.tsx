import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";

import { type Board, fetchBoard, fetchCounts, syncNow, type TicketRow } from "./api";
import { SupportInboxPage } from "./SupportInboxPage";

jest.mock("@dashboard/components/AppLayout/TopNav", () => ({
  TopNav: ({ children }: { children: ReactNode }) => <header>{children}</header>,
}));

jest.mock("./api", () => ({
  ...jest.requireActual("./api"),
  fetchBoard: jest.fn(),
  fetchCounts: jest.fn(),
  syncNow: jest.fn(),
}));

const now = 1_795_773_600;
const ticket = (id: number, subject: string, lastAt: number, waitingSince: number): TicketRow => ({
  id,
  subject,
  lastAt,
  waitingSince,
  store: "ghw",
  status: "waiting_us",
  kind: "customer",
  kindReason: "",
  kindBy: "",
  email: "",
  name: "",
  anonymous: true,
  channels: ["chat"],
  snippet: "",
  lastBy: "customer",
  waitingSeconds: now - waitingSince,
  thanksOnly: false,
  junkRescued: false,
  orderNumbers: [],
  openedAt: now - 86400,
  order: null,
});

const board: Board = {
  tickets: [
    ticket(1, "Previous inquiry", now - 3600, now - 86400 * 10),
    ticket(2, "Follow-up in an old conversation", now - 120, now - 86400 * 5),
  ],
  counts: { waiting_us: 2 },
  sync: { at: now - 600, errors: [] },
  now,
};

beforeEach(() => {
  jest.clearAllMocks();
  window.localStorage.clear();
  (fetchBoard as jest.Mock).mockResolvedValue(board);
});

it("migrates the old default and shows latest messages ahead of long-unanswered tickets", async () => {
  window.localStorage.setItem("support-inbox-filters", JSON.stringify({ sort: "wait" }));
  render(
    <MemoryRouter>
      <SupportInboxPage />
    </MemoryRouter>,
  );

  await screen.findByText("Follow-up in an old conversation");
  const rows = screen.getAllByRole("row");
  expect(rows[1]).toHaveTextContent("Follow-up in an old conversation");
  expect(rows[2]).toHaveTextContent("Previous inquiry");
  expect(screen.getByText("Unanswered for")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "wait" } });
  expect(screen.getAllByRole("row")[1]).toHaveTextContent("Previous inquiry");
});

it("keeps a manual sync pending until the server records a completed pass", async () => {
  jest.useFakeTimers();
  try {
    (syncNow as jest.Mock).mockResolvedValue({ started: true, previousAt: now - 300 });
    (fetchCounts as jest.Mock)
      .mockResolvedValueOnce({ syncedAt: now - 300 })
      .mockResolvedValueOnce({ syncedAt: now });

    render(
      <MemoryRouter>
        <SupportInboxPage />
      </MemoryRouter>,
    );
    await screen.findByText("Follow-up in an old conversation");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Check mail now" }));
    });
    await act(async () => {
      jest.advanceTimersByTime(6000);
    });
    expect(screen.getByRole("button", { name: "Checking mail and chats…" })).toBeDisabled();
    expect(fetchCounts).toHaveBeenCalledTimes(1);
    expect(fetchBoard).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(6000);
    });
    expect(screen.getByRole("button", { name: "Check mail now" })).toBeEnabled();
    expect(fetchBoard).toHaveBeenCalledTimes(2);
  } finally {
    jest.useRealTimers();
  }
});
