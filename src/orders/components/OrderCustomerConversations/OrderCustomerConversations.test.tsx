import Wrapper from "@test/wrapper";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";

import {
  OrderCustomerConversations,
  resolveFallbackSenderEmail,
} from "./OrderCustomerConversations";

const mockAuthenticatedFetch = jest.fn();

jest.mock("@dashboard/legacy-sdk", (): Record<string, unknown> => {
  const actualLegacySdk: Record<string, unknown> = jest.requireActual("@dashboard/legacy-sdk");

  return {
    ...actualLegacySdk,
    createFetch:
      (): typeof fetch =>
      (...args): Promise<Response> =>
        mockAuthenticatedFetch(...args),
  };
});

jest.mock("@dashboard/components/Card", () => ({
  DashboardCard: Object.assign(
    ({ children }: { children: ReactNode }) => <div>{children}</div>,
    {
      Header: ({ children }: { children: ReactNode }) => <div>{children}</div>,
      Title: ({ children }: { children: ReactNode }) => <div>{children}</div>,
      Toolbar: ({ children }: { children: ReactNode }) => <div>{children}</div>,
      Content: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    },
  ),
}));

const conversationsResponse = {
  email: "customer@example.com",
  senderEmail: "info@ruslibrary.com",
  senderName: "RusLibrary",
  channelSlug: "default-channel",
  conversations: [
    {
      id: 124,
      source: "chatwoot",
      subject: "",
      status: "open",
      inboxId: 1,
      createdAt: 1774520603,
      lastActivityAt: 1774520603,
      chatwootUrl: "https://chat.ruslibrary.com/app/accounts/1/conversations/124",
      messages: [
        {
          id: 878,
          content: "Do you stock this product?",
          messageType: 0,
          contentType: "text",
          createdAt: 1774520603,
          senderName: "Customer Name",
          attachments: [],
        },
        {
          id: 881,
          content: "Yes, it is available.",
          messageType: 1,
          contentType: "text",
          createdAt: 1774520703,
          senderName: "Support Agent",
          attachments: [],
        },
      ],
    },
    {
      id: "email:petina-message-id",
      source: "email",
      subject: "Order 487 has been fully paid",
      status: "email",
      inboxId: 0,
      createdAt: 1784901293,
      lastActivityAt: 1784901293,
      chatwootUrl: "",
      messages: [
        {
          id: "email-message:petina-message-id",
          content: "I received two different bags of herbs.",
          messageType: "incoming",
          contentType: "text",
          createdAt: 1784901293,
          senderName: "Julija Petina",
          attachments: [],
        },
      ],
    },
  ],
};

describe("OrderCustomerConversations", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("loads and renders Chatwoot and email conversations for the order email", async () => {
    // Arrange
    mockAuthenticatedFetch.mockResolvedValue({
      ok: true,
      json: async () => conversationsResponse,
    });

    // Act
    render(
      <Wrapper>
        <MemoryRouter>
        <OrderCustomerConversations
          email="customer@example.com"
          orderId="T3JkZXI6NTAx"
          orderNumber="501"
          channelSlug="default-channel"
        />
        </MemoryRouter>
      </Wrapper>,
    );

    // Assert
    expect(await screen.findByText("Do you stock this product?")).toBeInTheDocument();
    expect(screen.getByText("Yes, it is available.")).toBeInTheDocument();
    expect(screen.getByText("Email: Order 487 has been fully paid")).toBeInTheDocument();
    expect(screen.getByText("I received two different bags of herbs.")).toBeInTheDocument();
    expect(screen.getByText("Julija Petina", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("Customer Name", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("Support", { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open" })).toHaveAttribute(
      "href",
      "https://chat.ruslibrary.com/app/accounts/1/conversations/124",
    );
    expect(mockAuthenticatedFetch).toHaveBeenCalledWith(
      "https://chat.ruslibrary.com/cw/ghw-bot?email=customer%40example.com&orderId=T3JkZXI6NTAx",
      expect.objectContaining({ method: "GET", signal: expect.any(AbortSignal) }),
    );
  });

  it("uses the RusLibrary sender for the book channel before the server response arrives", () => {
    expect(resolveFallbackSenderEmail({ channelSlug: "default-channel" })).toBe(
      "info@ruslibrary.com",
    );
    expect(resolveFallbackSenderEmail({ channelSlug: "globalhealingweb" })).toBe(
      "info@globalhealingweb.com",
    );
  });

  it("does not call the integration when the order has no email", () => {
    // Arrange & Act
    render(
      <Wrapper>
        <MemoryRouter>
        <OrderCustomerConversations email={null} orderId={null} orderNumber={null} />
        </MemoryRouter>
      </Wrapper>,
    );

    // Assert
    expect(screen.getByText("No customer email is available")).toBeInTheDocument();
    expect(mockAuthenticatedFetch).not.toHaveBeenCalled();
  });

  it("shows an error and retries the request", async () => {
    // Arrange
    mockAuthenticatedFetch.mockResolvedValueOnce({ ok: false, status: 502 }).mockResolvedValueOnce({
      ok: true,
      json: async () => conversationsResponse,
    });

    render(
      <Wrapper>
        <MemoryRouter>
        <OrderCustomerConversations
          email="customer@example.com"
          orderId="T3JkZXI6NTAx"
          orderNumber="501"
          channelSlug="default-channel"
        />
        </MemoryRouter>
      </Wrapper>,
    );

    await screen.findByText("Could not load customer conversations");

    // Act
    screen.getByRole("button", { name: "Try again" }).click();

    // Assert
    await waitFor(() => {
      expect(screen.getByText("Do you stock this product?")).toBeInTheDocument();
    });
    expect(mockAuthenticatedFetch).toHaveBeenCalledTimes(2);
  });

  it("sends an email for the current order and refreshes the conversation history", async () => {
    // Arrange
    mockAuthenticatedFetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => conversationsResponse,
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => conversationsResponse,
      });

    const user = userEvent.setup();

    render(
      <Wrapper>
        <MemoryRouter>
        <OrderCustomerConversations
          email="customer@example.com"
          orderId="T3JkZXI6NTAx"
          orderNumber="501"
        />
        </MemoryRouter>
      </Wrapper>,
    );

    await screen.findByText("Do you stock this product?");

    // Act
    await user.type(screen.getByLabelText("Subject"), "Delivery update");
    await user.type(screen.getByLabelText("Message"), "Your package is on the way.");
    await user.click(screen.getByRole("button", { name: "Send email" }));

    // Assert
    await screen.findByText("Email sent");
    expect(mockAuthenticatedFetch).toHaveBeenNthCalledWith(
      2,
      "https://chat.ruslibrary.com/cw/ghw-bot",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send-email",
          orderId: "T3JkZXI6NTAx",
          subject: "Delivery update",
          message: "Your package is on the way.",
        }),
      }),
    );
    expect(screen.getByLabelText("Message")).toHaveValue("");
    expect(mockAuthenticatedFetch).toHaveBeenCalledTimes(3);
  });
});
