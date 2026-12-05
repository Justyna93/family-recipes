"use client";

import { useState, useRef } from "react";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

interface ImageUploadProps {
  slug: string;
  /** Current photo, or null when the recipe has none yet. */
  imageUrl?: string | null;
  /** Used as the alt text for the current photo. */
  alt?: string;
  onUploaded: (url: string) => void;
}

export default function ImageUpload({
  slug,
  imageUrl = null,
  alt = "",
  onUploaded,
}: ImageUploadProps) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  async function handleFile(file: File) {
    setError("");

    if (!file.type.startsWith("image/")) {
      setError("Please choose an image file");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError("That image is too large (max 10 MB)");
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("slug", slug);

      const res = await fetch(`/api/recipes/${slug}`, {
        method: "PUT",
        body: formData,
      });

      if (res.ok) {
        const data = await res.json();
        onUploaded(data.image_url);
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Upload failed — please try again");
      }
    } catch {
      setError("Upload failed — please try again");
    }
    setUploading(false);
  }

  function pickFile() {
    if (uploading) return;
    fileRef.current?.click();
  }

  const input = (
    <input
      ref={fileRef}
      type="file"
      accept="image/*"
      className="hidden"
      onChange={(e) => {
        const file = e.target.files?.[0];
        // Reset so picking the same file again still fires onChange.
        e.target.value = "";
        if (file) handleFile(file);
      }}
    />
  );

  if (imageUrl) {
    return (
      <div>
        <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-stone-100 dark:bg-stone-800 group">
          {input}
          <img src={imageUrl} alt={alt} className="w-full h-full object-cover" />

          <button
            type="button"
            onClick={pickFile}
            disabled={uploading}
            className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-lg bg-black/60 hover:bg-black/75 text-white text-sm font-medium px-3 py-1.5 backdrop-blur-sm transition-colors disabled:opacity-60"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.8}
                d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"
              />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.8}
                d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"
              />
            </svg>
            {uploading ? "Uploading..." : "Change photo"}
          </button>

          {uploading && (
            <div className="absolute inset-0 bg-black/30 pointer-events-none" />
          )}
        </div>

        {error && (
          <p className="text-sm text-red-600 dark:text-red-400 mt-2">{error}</p>
        )}
      </div>
    );
  }

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        onClick={pickFile}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            pickFile();
          }
        }}
        className="w-full h-48 sm:h-64 bg-stone-100 dark:bg-stone-800 rounded-xl border-2 border-dashed border-stone-300 dark:border-stone-600 flex flex-col items-center justify-center gap-2 cursor-pointer hover:border-amber-400 dark:hover:border-amber-500 transition-colors"
      >
        {input}
        {uploading ? (
          <p className="text-sm text-stone-500 dark:text-stone-400">Uploading...</p>
        ) : (
          <>
            <svg
              className="w-8 h-8 text-stone-300 dark:text-stone-600"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 4v16m8-8H4" />
            </svg>
            <p className="text-sm text-stone-400 dark:text-stone-500">Tap to upload a photo</p>
          </>
        )}
      </div>

      {error && (
        <p className="text-sm text-red-600 dark:text-red-400 mt-2">{error}</p>
      )}
    </div>
  );
}
