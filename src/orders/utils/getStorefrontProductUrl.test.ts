import { getStorefrontProductUrl } from "./getStorefrontProductUrl";

describe("getStorefrontProductUrl", () => {
  it.each([
    ["default-channel", "book-title", "https://ruslibrary.com/product/book-title"],
    ["globahleangweb", "skin-care", "https://globalhealingweb.com/product/skin-care"],
  ])("maps %s to its public store", (channel, slug, expected) => {
    expect(getStorefrontProductUrl(channel, slug)).toBe(expected);
  });

  it.each(["dev-pricing", "amz-partner", "globalwell", "unknown", "__proto__"])(
    "does not guess a store for %s",
    channel => {
      expect(getStorefrontProductUrl(channel, "book-title")).toBeNull();
    },
  );

  it("does not link a missing product", () => {
    expect(getStorefrontProductUrl("default-channel", null)).toBeNull();
  });
});
