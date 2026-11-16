import Wrapper from "@test/wrapper";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route } from "react-router-dom";

import * as api from "./api";
import { type Draft, type Party } from "./api";
import { ZonosDraftPage } from "./ZonosDraftPage";

jest.mock("./api", () => ({ loadDraft: jest.fn(), saveDraft: jest.fn() }));
jest.mock("@dashboard/components/WindowTitle", () => ({ WindowTitle: () => null }));

const mocked = { loadDraft: jest.spyOn(api, "loadDraft"), saveDraft: jest.spyOn(api, "saveDraft") };
const party: Party = {
  firstName: "Test",
  lastName: "Recipient",
  companyName: "",
  email: "test@example.test",
  phone: "",
  line1: "Example street",
  line2: "",
  locality: "New York",
  administrativeAreaCode: "NY",
  postalCode: "10001",
  countryCode: "US",
};
const draft: Draft = {
  source: {
    number: 855,
    currency: "USD",
    fingerprint: "test",
    status: "unfulfilled",
    recipient: party,
    items: [
      { id: "1", sku: "test-1", description: "Example capsules", quantity: 1, sourcePrice: "54" },
    ],
  },
  form: {
    recipient: party,
    sender: { ...party, countryCode: "KZ" },
    notes: "",
    tracking: "",
    items: [{ id: "1", price: null, countryOfOrigin: "RU" }],
  },
  revision: 1,
  sourceChanged: false,
  updatedAt: null,
  updatedBy: null,
};

const show = () =>
  render(
    <MemoryRouter initialEntries={["/orders/us-shipments/855/zonos"]}>
      <Wrapper>
        <Route path="/orders/us-shipments/:orderNumber/zonos">
          <ZonosDraftPage orderNumber="855" />
        </Route>
      </Wrapper>
    </MemoryRouter>,
  );

beforeEach(() => {
  mocked.loadDraft.mockReset().mockResolvedValue(draft);
  mocked.saveDraft
    .mockReset()
    .mockResolvedValue({ revision: 2, updatedAt: "2026-11-17T00:00:00Z", updatedBy: "staff" });
});

it("loads blank prices without making a write and saves a preparation note", async () => {
  // Arrange
  show();
  expect(await screen.findByText("Example capsules")).toBeInTheDocument();
  expect(screen.getByRole("spinbutton")).toHaveValue(null);
  expect(mocked.saveDraft).not.toHaveBeenCalled();
  // Act
  fireEvent.change(screen.getByLabelText("Заметки к подготовке"), {
    target: { value: "Check parcel" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
  // Assert
  await waitFor(() => expect(mocked.saveDraft).toHaveBeenCalledTimes(1));
  expect(mocked.saveDraft.mock.calls[0][1]).toEqual({ ...draft.form, notes: "Check parcel" });
  await waitFor(() =>
    expect(screen.queryByText("Есть несохранённые изменения")).not.toBeInTheDocument(),
  );
});

it("restores invoice prices only when requested", async () => {
  // Arrange
  show();
  await screen.findByText("Example capsules");
  // Act
  fireEvent.click(screen.getByRole("button", { name: "Заполнить цены из заказа" }));
  fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
  // Assert
  await waitFor(() => expect(mocked.saveDraft).toHaveBeenCalledTimes(1));
  expect(mocked.saveDraft.mock.calls[0][1].items[0].price).toBe("54");
});

it("keeps unsaved content visible after a conflict", async () => {
  // Arrange
  mocked.saveDraft.mockRejectedValue(new Error("Another tab saved this draft"));
  show();
  await screen.findByText("Example capsules");
  // Act
  fireEvent.change(screen.getByLabelText("Заметки к подготовке"), {
    target: { value: "My change" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
  // Assert
  expect(await screen.findByRole("alert")).toHaveTextContent("Another tab saved this draft");
  expect(screen.getByLabelText("Заметки к подготовке")).toHaveValue("My change");
  expect(screen.getByText("Есть несохранённые изменения")).toBeInTheDocument();
});
