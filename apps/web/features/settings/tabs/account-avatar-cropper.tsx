"use client";

import React, { useRef, useState } from "react";
import { Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";

export interface AccountAvatarCropperProps {
  readonly currentAvatarUrl: string | null;
  readonly displayName: string;
  readonly onApplyAvatar: (dataUrl: string | null) => void;
}

const ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_FILE_BYTES = 2 * 1024 * 1024;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "OP";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function renderCroppedAvatarDataUrl(
  img: HTMLImageElement,
  zoom: number,
  offsetX: number,
  offsetY: number
): string | null {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const baseScale = Math.max(size / img.naturalWidth, size / img.naturalHeight);
  const scale = baseScale * zoom;
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  const dx = (size - drawW) / 2 + offsetX;
  const dy = (size - drawH) / 2 + offsetY;

  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(img, dx, dy, drawW, drawH);
  return canvas.toDataURL("image/webp", 0.9);
}

export function AccountAvatarCropper({
  currentAvatarUrl,
  displayName,
  onApplyAvatar,
}: AccountAvatarCropperProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [zoom, setZoom] = useState(1.1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [fileError, setFileError] = useState("");
  const previewImgRef = useRef<HTMLImageElement | null>(null);

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    setFileError("");
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!ALLOWED_TYPES.has(file.type)) {
      setFileError("Select a PNG, JPEG, or WebP image.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setFileError("Image must be 2 MB or smaller.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return;
      setSourceUrl(reader.result);
      setZoom(1.1);
      setOffsetX(0);
      setOffsetY(0);
      setCropOpen(true);
    };
    reader.readAsDataURL(file);
  }

  function handleApplyCrop() {
    const img = previewImgRef.current;
    if (!img) return;
    const cropped = renderCroppedAvatarDataUrl(img, zoom, offsetX, offsetY);
    if (!cropped) {
      setFileError("Unable to process image in this browser.");
      return;
    }
    onApplyAvatar(cropped);
    setCropOpen(false);
    setSourceUrl(null);
  }

  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="relative h-16 w-16 rounded-full border border-strong bg-elevated overflow-hidden flex items-center justify-center shrink-0">
        {currentAvatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={currentAvatarUrl}
            alt={`${displayName} avatar`}
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="text-[16px] font-semibold font-mono text-accent">
            {getInitials(displayName)}
          </span>
        )}
      </div>

      <div className="space-y-2 min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileChange}
            className="sr-only"
            aria-label="Upload avatar image"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            Upload &amp; crop
          </Button>
          {currentAvatarUrl && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onApplyAvatar(null)}
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              Remove
            </Button>
          )}
        </div>
        <p className="text-[12px] text-ink-muted">
          PNG, JPEG, or WebP up to 2 MB. Cropped to 256×256px locally before save.
        </p>
        {fileError && (
          <p role="alert" className="text-[12px] text-status-critical-fg">
            {fileError}
          </p>
        )}
      </div>

      <Modal
        open={cropOpen}
        onClose={() => setCropOpen(false)}
        title="Crop profile avatar"
        description="Adjust zoom and alignment inside the circular frame before applying."
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setCropOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={handleApplyCrop}>
              Apply crop
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="mx-auto h-48 w-48 rounded-full border-2 border-focus bg-code overflow-hidden relative flex items-center justify-center">
            {sourceUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                ref={previewImgRef}
                src={sourceUrl}
                alt="Avatar crop preview"
                style={{
                  transform: `translate(${offsetX}px, ${offsetY}px) scale(${zoom})`,
                }}
                className="max-w-none h-full w-full object-cover select-none"
              />
            )}
          </div>

          <div className="space-y-3">
            <label className="block space-y-1 text-[12.5px] text-ink-secondary">
              <span className="flex justify-between">
                <span>Zoom</span>
                <span className="font-mono text-ink-muted">{zoom.toFixed(2)}×</span>
              </span>
              <input
                type="range"
                min={1}
                max={2.4}
                step={0.05}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="w-full accent-action"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1 text-[12px] text-ink-secondary">
                <span>Horizontal</span>
                <input
                  type="range"
                  min={-60}
                  max={60}
                  step={2}
                  value={offsetX}
                  onChange={(e) => setOffsetX(Number(e.target.value))}
                  className="w-full accent-action"
                />
              </label>
              <label className="block space-y-1 text-[12px] text-ink-secondary">
                <span>Vertical</span>
                <input
                  type="range"
                  min={-60}
                  max={60}
                  step={2}
                  value={offsetY}
                  onChange={(e) => setOffsetY(Number(e.target.value))}
                  className="w-full accent-action"
                />
              </label>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
