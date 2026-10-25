import { createContext, type MouseEvent, type ReactNode, useContext, useState } from "react";

import styles from "./UsShipmentsPage.module.css";

interface Preview {
  src: string;
  x: number;
  y: number;
}

const PreviewContext = createContext<(preview: Preview | null) => void>(() => undefined);

const PREVIEW_PX = 320;
const GAP = 16;

/** Saleor thumbnails take the size in the URL: show the hover preview at 512 px. */
export const largeImage = (src: string): string => src.replace(/\/\d+\/$/, "/512/");

const place = (x: number, y: number): { left: number; top: number } => ({
  left: x + GAP + PREVIEW_PX > window.innerWidth ? Math.max(GAP, x - GAP - PREVIEW_PX) : x + GAP,
  top: Math.min(Math.max(GAP, y - PREVIEW_PX / 2), window.innerHeight - PREVIEW_PX - GAP),
});

export const PreviewProvider = ({ children }: { children: ReactNode }): JSX.Element => {
  const [preview, setPreview] = useState<Preview | null>(null);

  return (
    <PreviewContext.Provider value={setPreview}>
      {children}
      {preview && (
        <div className={styles.preview} style={place(preview.x, preview.y)} aria-hidden>
          <img src={largeImage(preview.src)} alt="" />
        </div>
      )}
    </PreviewContext.Provider>
  );
};

interface PreviewImageProps {
  src: string | null;
  className?: string;
  alt?: string;
}

/** A product image that shows a large preview next to the cursor while hovered. */
export const PreviewImage = ({ src, className, alt = "" }: PreviewImageProps): JSX.Element => {
  const setPreview = useContext(PreviewContext);
  const follow = (event: MouseEvent): void => {
    if (src) {
      setPreview({ src, x: event.clientX, y: event.clientY });
    }
  };

  if (!src) {
    return <span className={className} />;
  }

  return (
    <img
      className={className}
      src={src}
      alt={alt}
      loading="lazy"
      draggable={false}
      onMouseEnter={follow}
      onMouseMove={follow}
      onMouseLeave={() => setPreview(null)}
    />
  );
};
