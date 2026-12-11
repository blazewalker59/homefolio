import { useRef, useState } from "react";
import { Camera, ImagePlus, X } from "lucide-react";
import type { InferSelectModel } from "drizzle-orm";
import type { homes } from "@/db/schema";
import { removeHomePhotoFn, uploadHomePhotoFn } from "@/server/home";
import {
  UNSUPPORTED_IMAGE_MESSAGE,
  isSupportedWebImage,
  optimizeImage,
} from "@/lib/image";

type Home = InferSelectModel<typeof homes>;

async function fileToBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  let binary = "";
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i++)
    binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

/** Home photo card (settings): upload, change or remove the hero photo. */
export function HomePhoto({ home }: { home: Home }) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [pending, setPending] = useState(false);

  const photoUrl = home.photoStorageKey
    ? `/api/documents/${encodeURIComponent(home.photoStorageKey)}?v=${new Date(home.updatedAt).getTime()}`
    : null;

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file later
    if (!file) return;

    if (!isSupportedWebImage(file)) {
      alert(UNSUPPORTED_IMAGE_MESSAGE);
      return;
    }

    setPending(true);
    try {
      const optimized = await optimizeImage(file, {
        maxEdge: 2048,
        quality: 0.82,
      });
      const fileContent = await fileToBase64(optimized);
      await uploadHomePhotoFn({
        data: {
          fileContent,
          mimeType: optimized.type || "image/jpeg",
          filename: optimized.name,
        },
      });
      window.location.reload();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to upload photo");
      setPending(false);
    }
  }

  async function handleRemove() {
    if (!confirm("Remove the home photo?")) return;
    setPending(true);
    try {
      await removeHomePhotoFn();
      window.location.reload();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to remove photo");
      setPending(false);
    }
  }

  return (
    <div className="relative aspect-[16/9] w-full overflow-hidden rounded-[1.2rem] border-2 border-[var(--line-strong)] bg-[var(--sand)]">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/gif,image/webp"
        className="hidden"
        onChange={handleFile}
        aria-label="Choose a photo of your home"
      />
      {photoUrl ? (
        <>
          <img
            src={photoUrl}
            alt="Your home"
            className="h-full w-full object-cover"
            decoding="async"
          />
          <div className="absolute right-3 top-3 flex gap-2">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={pending}
              className="btn-secondary px-3 py-1 text-xs"
            >
              <Camera
                className="h-3.5 w-3.5"
                strokeWidth={2}
                aria-hidden="true"
              />
              {pending ? "Saving…" : "Change"}
            </button>
            <button
              type="button"
              onClick={handleRemove}
              disabled={pending}
              aria-label="Remove photo"
              className="btn-secondary px-2 py-1"
            >
              <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={pending}
          className="flex h-full w-full flex-col items-center justify-center gap-2 text-[var(--sea-ink-soft)] hover:text-[var(--sea-ink)] disabled:opacity-60"
        >
          <ImagePlus
            className="h-7 w-7"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span className="text-sm font-bold">
            {pending ? "Uploading…" : "Add a photo of your home"}
          </span>
        </button>
      )}
    </div>
  );
}
