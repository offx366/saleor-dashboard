/* Images the owner attaches to a reply: read, shrink big photos, keep within the mail bridge's limits. */

export const MAX_IMAGES = 5;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 12 * 1024 * 1024;

const SHRINK_ABOVE_BYTES = 1.5 * 1024 * 1024;
const MAX_SIDE = 1800;
const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];

export interface ReplyImage {
  id: string;
  name: string;
  type: string;
  size: number;
  dataUrl: string;
}

export const isAcceptedImage = (file: File): boolean =>
  ACCEPTED.includes(file.type) || /^image\//.test(file.type);

const readAsDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("The image could not be read"));
    reader.readAsDataURL(blob);
  });

const dataUrlBytes = (dataUrl: string): number => Math.floor(((dataUrl.split(",")[1] ?? "").length * 3) / 4);

/** A big photo (or HEIC/GIF the bridge cannot send) becomes a JPEG of at most 1800 px. */
const shrink = async (file: File): Promise<{ dataUrl: string; type: string }> => {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");

  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);

  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("The image could not be resized");
  }

  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

  return { dataUrl: canvas.toDataURL("image/jpeg", 0.85), type: "image/jpeg" };
};

export const toReplyImage = async (file: File): Promise<ReplyImage> => {
  const sendable = ACCEPTED.includes(file.type);
  let dataUrl: string;
  let type = file.type;

  if (sendable && file.size <= SHRINK_ABOVE_BYTES) {
    dataUrl = await readAsDataUrl(file);
  } else {
    ({ dataUrl, type } = await shrink(file));
  }

  const size = dataUrlBytes(dataUrl);

  if (size > MAX_IMAGE_BYTES) {
    throw new Error(`${file.name || "The image"} is larger than 8 MB`);
  }

  const base = (file.name || "photo").replace(/\.[a-z0-9]+$/i, "");
  const extension = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";

  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name: `${base}.${extension}`,
    type,
    size,
    dataUrl,
  };
};

/** Add files to the list within the limits; returns the new list and what was refused. */
export const addImages = async (
  current: ReplyImage[],
  files: File[],
): Promise<{ images: ReplyImage[]; refused: string[] }> => {
  const images = [...current];
  const refused: string[] = [];

  for (const file of files) {
    if (!isAcceptedImage(file)) {
      refused.push(`${file.name || "file"}: not an image`);
      continue;
    }

    if (images.length >= MAX_IMAGES) {
      refused.push(`${file.name || "image"}: at most ${MAX_IMAGES} images`);
      continue;
    }

    try {
      const image = await toReplyImage(file);
      const total = images.reduce((sum, item) => sum + item.size, 0) + image.size;

      if (total > MAX_TOTAL_BYTES) {
        refused.push(`${file.name || "image"}: the images would exceed 12 MB together`);
        continue;
      }

      images.push(image);
    } catch (reason) {
      refused.push(reason instanceof Error ? reason.message : String(reason));
    }
  }

  return { images, refused };
};

export const formatBytes = (bytes: number): string =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export const toAttachments = (images: ReplyImage[]): Array<{ filename: string; contentBase64: string }> =>
  images.map(image => ({ filename: image.name, contentBase64: image.dataUrl.split(",")[1] ?? "" }));

/** Images on the clipboard or in a drop: from ``files`` and, for apps that only fill ``items``, from the items. */
export const imagesFromTransfer = (data: DataTransfer | null | undefined): File[] => {
  if (!data) {
    return [];
  }

  const files: File[] = Array.from(data.files ?? []).filter(file => file.type.startsWith("image/"));

  Array.from(data.items ?? []).forEach(item => {
    if (item.kind === "file" && item.type.startsWith("image/")) {
      const file = item.getAsFile();

      if (file && !files.some(known => known.name === file.name && known.size === file.size && known.type === file.type)) {
        files.push(file);
      }
    }
  });

  return files;
};
