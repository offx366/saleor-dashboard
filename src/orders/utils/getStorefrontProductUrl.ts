export const getStorefrontProductUrl = (
  channelSlug: string | null | undefined,
  productSlug: string | null | undefined,
): string | null => {
  const origin =
    channelSlug === "default-channel"
      ? "https://ruslibrary.com"
      : channelSlug === "globahleangweb"
        ? "https://globalhealingweb.com"
        : null;

  if (!origin || !productSlug?.trim()) {
    return null;
  }

  return `${origin}/product/${encodeURIComponent(productSlug)}`;
};
