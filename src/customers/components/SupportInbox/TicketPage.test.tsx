import Wrapper from "@test/wrapper";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";

import * as api from "./api";
import { QUICK_INSTRUCTIONS, TicketPage } from "./TicketPage";

jest.mock("@dashboard/components/AppLayout/TopNav", () => ({
  TopNav: ({ title, children }: { title: ReactNode; children?: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

jest.mock("./api", () => {
  const actual = jest.requireActual("./api");

  return {
    ...actual,
    fetchTicket: jest.fn(),
    fetchAttachment: jest.fn(),
    startDraft: jest.fn(),
    getDraft: jest.fn(),
    saveDraft: jest.fn(),
    sendReply: jest.fn(),
    setStatus: jest.fn(),
    discardDraft: jest.fn(),
    linkOrder: jest.fn(),
  };
});

const mocked = api as jest.Mocked<typeof api>;

const view = (): api.TicketView => ({
  ticket: {
    id: 7,
    store: "ghw",
    status: "waiting_us",
    kind: "customer",
    kindReason: "Saleor customer (1 order(s))",
    kindBy: "rules",
    email: "lien@icloud.com",
    name: "Lienisdey Hernandez",
    anonymous: false,
    channels: ["email", "hermes"],
    subject: "Hello",
    snippet: "I need an update",
    lastAt: 1_794_500_000,
    lastBy: "customer",
    waitingSince: 1_794_490_000,
    waitingSeconds: 10_000,
    thanksOnly: false,
    junkRescued: true,
    orderNumbers: [839],
    openedAt: 1_794_495_000,
    order: null,
    manualStatus: null,
    orderManual: null,
    primaryOrder: 839,
    mailStores: ["ghw"],
  },
  messages: [
    {
      key: "email:<a>",
      channel: "email",
      direction: "in",
      at: 1_794_490_000,
      sentBy: "customer",
      mailbox: "Junk",
      subject: "Hello",
      fromName: "Lienisdey",
      fromEmail: "lien@icloud.com",
      conversationId: null,
      text: "I need an update on order 839",
      full: null,
    },
  ],
  orders: [],
  replyOptions: { email: { to: "lien@icloud.com", from: "info@globalhealingweb.com", subject: "Re: Hello" }, chats: [] },
  drafts: [],
  sends: [],
  events: [],
  hermesDrafts: [],
});

const readyDraft: api.Draft = {
  id: 31,
  ticketId: 7,
  engine: "terra",
  status: "ready",
  channel: "email",
  subject: "Re: Your order #839",
  body: "Hello Lienisdey, your order #839 is waiting for the item from our supplier.",
  ownerNote: "Проверь срок поставки",
  instruction: "",
  baseBody: "",
  suggestStatus: "waiting_customer",
  error: null,
  by: "owner@shop",
  createdAt: 1,
  updatedAt: 2,
};

beforeEach(() => {
  mocked.fetchTicket.mockReset().mockResolvedValue(view());
  mocked.startDraft.mockReset().mockResolvedValue({ ...readyDraft, status: "pending", body: "", subject: "" });
  mocked.getDraft.mockReset().mockResolvedValue(readyDraft);
  mocked.saveDraft.mockReset().mockResolvedValue({ ...readyDraft, status: "edited" });
  mocked.sendReply.mockReset().mockResolvedValue({ ...view(), send: { status: "sent", sendId: 1 } });
});

jest.setTimeout(15_000);

it("an AI draft lands in the box and nothing is sent until Send now is confirmed", async () => {
  const user = userEvent.setup();

  render(
    <Wrapper>
      <TicketPage id={7} />
    </Wrapper>,
  );

  expect(await screen.findByText("I need an update on order 839")).toBeInTheDocument();
  expect(screen.getByText("was in Junk")).toBeInTheDocument();
  expect(mocked.fetchTicket).toHaveBeenCalledWith(7, false);

  await user.click(screen.getByRole("button", { name: /Generate reply/ }));
  expect(mocked.startDraft).toHaveBeenCalledWith(7, "terra", "email", "", "");

  expect(await screen.findByRole("button", { name: /GPT-6.1 Terra is writing/ })).toBeDisabled();

  // The page polls the draft every 2 s.
  await waitFor(() => expect(screen.getByLabelText("Reply")).toHaveValue(readyDraft.body), { timeout: 5000 });
  expect(screen.getByLabelText("Subject")).toHaveValue("Re: Your order #839");
  expect(screen.getByText("Проверь срок поставки")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: /Send…/ }));
  expect(mocked.sendReply).not.toHaveBeenCalled();
  expect(screen.getByText("lien@icloud.com", { selector: "b" })).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: /Send now/ }));
  await waitFor(() => expect(mocked.sendReply).toHaveBeenCalledTimes(1));

  const args = mocked.sendReply.mock.calls[0][0];

  expect(args).toMatchObject({ id: 7, channel: "email", subject: "Re: Your order #839", body: readyDraft.body, draftId: 31 });
  expect(args.sendKey).toMatch(/^[A-Za-z0-9_-]{8,80}$/);
  expect(await screen.findByText(/Sent to lien@icloud.com/)).toBeInTheDocument();
  expect(screen.getByLabelText("Reply")).toHaveValue("");
});

it("cancel closes the confirmation without sending", async () => {
  const user = userEvent.setup();

  render(
    <Wrapper>
      <TicketPage id={7} />
    </Wrapper>,
  );

  await screen.findByText("I need an update on order 839");
  await user.type(screen.getByLabelText("Reply"), "Thank you, we are on it.");
  await user.click(screen.getByRole("button", { name: /Send…/ }));
  await user.click(screen.getByRole("button", { name: /Cancel/ }));

  expect(mocked.sendReply).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: /Send now/ })).not.toBeInTheDocument();
});

it("an unknown send outcome warns and keeps the text", async () => {
  mocked.sendReply.mockResolvedValue({ ...view(), send: { status: "unknown", sendId: 2, error: "no answer" } });

  const user = userEvent.setup();

  render(
    <Wrapper>
      <TicketPage id={7} />
    </Wrapper>,
  );

  await screen.findByText("I need an update on order 839");
  await user.type(screen.getByLabelText("Reply"), "Hello");
  await user.click(screen.getByRole("button", { name: /Send…/ }));
  await user.click(screen.getByRole("button", { name: /Send now/ }));

  expect(await screen.findByText(/Check the Sent folder before sending again/)).toBeInTheDocument();
  expect(screen.getByLabelText("Reply")).toHaveValue("Hello");
});

it("the owner's own instruction, a quick prompt and the text in the box go to the AI", async () => {
  const user = userEvent.setup();

  render(
    <Wrapper>
      <TicketPage id={7} />
    </Wrapper>,
  );

  await screen.findByText("I need an update on order 839");
  await user.type(screen.getByLabelText("What should the reply say"), "скажи что заказ отправлен{Enter}");
  expect(mocked.startDraft).toHaveBeenLastCalledWith(7, "terra", "email", "скажи что заказ отправлен", "");

  await waitFor(() => expect(screen.getByLabelText("Reply")).toHaveValue(readyDraft.body), { timeout: 5000 });
  await user.click(screen.getByRole("button", { name: "Shorter, warmer" }));

  const shorter = QUICK_INSTRUCTIONS.find(item => item.label === "Shorter, warmer")!.text;

  expect(mocked.startDraft).toHaveBeenLastCalledWith(7, "terra", "email", shorter, readyDraft.body);
  expect(mocked.sendReply).not.toHaveBeenCalled();
});

it("a chat-only ticket answers in the chat by default", async () => {
  mocked.fetchTicket.mockResolvedValue({
    ...view(),
    replyOptions: {
      email: { to: "lien@icloud.com", from: "info@globalhealingweb.com", subject: "Your message to GlobalHealingWeb" },
      chats: [{ conversationId: 320, url: "https://chat.example/320" }],
      preferred: "chat",
    },
  });

  render(
    <Wrapper>
      <TicketPage id={7} />
    </Wrapper>,
  );

  await screen.findByText("I need an update on order 839");
  expect(screen.getByLabelText("Reply through")).toHaveValue("chat:320");
  expect(screen.queryByLabelText("Subject")).not.toBeInTheDocument();
});

it("attached images go out with the reply, only after Send now", async () => {
  const user = userEvent.setup();

  render(
    <Wrapper>
      <TicketPage id={7} />
    </Wrapper>,
  );

  await screen.findByText("I need an update on order 839");

  const png = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0])], "label.png", { type: "image/png" });

  await user.upload(screen.getByLabelText("Attach images"), png);
  expect(await screen.findByAltText("label.png")).toBeInTheDocument();
  await user.type(screen.getByLabelText("Reply"), "Here is the label.");
  await user.click(screen.getByRole("button", { name: /Send…/ }));
  expect(screen.getByText("1 image(s)")).toBeInTheDocument();
  expect(mocked.sendReply).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: /Send now/ }));
  await waitFor(() => expect(mocked.sendReply).toHaveBeenCalledTimes(1));

  const args = mocked.sendReply.mock.calls[0][0];

  expect(args.attachments).toEqual([{ filename: "label.png", contentBase64: "iVBORw0KGgoAAA==" }]);
});

it("Ctrl+V of a screenshot attaches it, also when only clipboard items carry it", async () => {
  render(
    <Wrapper>
      <TicketPage id={7} />
    </Wrapper>,
  );

  await screen.findByText("I need an update on order 839");

  const shot = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], "image.png", { type: "image/png" });
  const clipboardData = {
    files: [],
    items: [{ kind: "file", type: "image/png", getAsFile: () => shot }],
  };

  fireEvent.paste(screen.getByLabelText("What should the reply say"), { clipboardData });
  expect(await screen.findByAltText("image.png")).toBeInTheDocument();
  expect(mocked.sendReply).not.toHaveBeenCalled();
});

it("a customer's email screenshots show in the thread, a PDF as a link", async () => {
  const withFiles = view();

  withFiles.messages[0].attachments = [
    { name: "cart.png", type: "image/png", size: 20480, file: `${"a".repeat(64)}.png` },
    { name: "invoice.pdf", type: "application/pdf", size: 9000, file: `${"b".repeat(64)}.pdf` },
  ];
  mocked.fetchTicket.mockResolvedValue(withFiles);
  mocked.fetchAttachment.mockResolvedValue(new Blob(["x"], { type: "image/png" }));

  const createObjectURL = jest.fn(() => "blob:preview");

  Object.assign(URL, { createObjectURL, revokeObjectURL: jest.fn() });

  render(
    <Wrapper>
      <TicketPage id={7} />
    </Wrapper>,
  );

  const image = await screen.findByAltText("cart.png");

  expect(image).toHaveAttribute("src", "blob:preview");
  expect(mocked.fetchAttachment).toHaveBeenCalledWith("email:<a>", `${"a".repeat(64)}.png`);
  expect(await screen.findByText(/invoice\.pdf/)).toBeInTheDocument();
});
