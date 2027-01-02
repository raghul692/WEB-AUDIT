"use client";

import React, { useState } from "react";
import { Box, Layers, RotateCcw } from "lucide-react";
import {
  ENGINE_3D_LAYERS,
  ENGINE_CATALOG_ITEMS,
  type Engine3DLayer,
  type EngineCategory,
} from "./landing-data";

type LayerId = Exclude<EngineCategory, "all">;
type CameraPreset = "isometric" | "exploded" | "top";

const CAMERA_LABELS: Record<CameraPreset, string> = {
  isometric: "Isometric 3D",
  exploded: "Exploded Stack",
  top: "Top Plan",
};

const TONE_STYLES: Record<
  Engine3DLayer["accentTone"],
  { border: string; activeBorder: string; glow: string; tag: string; dot: string }
> = {
  amber: {
    border: "border-accent-border/70",
    activeBorder: "border-action",
    glow: "shadow-[0_20px_45px_-12px_rgba(226,148,75,0.28)]",
    tag: "text-accent",
    dot: "bg-action",
  },
  teal: {
    border: "border-status-verified-border",
    activeBorder: "border-status-verified-fg",
    glow: "shadow-[0_20px_45px_-12px_rgba(106,210,186,0.24)]",
    tag: "text-status-verified-fg",
    dot: "bg-status-verified-fg",
  },
  blue: {
    border: "border-status-low-border",
    activeBorder: "border-status-low-fg",
    glow: "shadow-[0_20px_45px_-12px_rgba(137,185,250,0.24)]",
    tag: "text-status-low-fg",
    dot: "bg-status-low-fg",
  },
  muted: {
    border: "border-dashed border-strong",
    activeBorder: "border-dashed border-ink-secondary",
    glow: "shadow-[0_18px_36px_-14px_rgba(0,0,0,0.45)]",
    tag: "text-ink-muted",
    dot: "bg-ink-muted",
  },
};

function computePlaneZ(index: number, camera: CameraPreset, selected: boolean): number {
  const reverseIdx = ENGINE_3D_LAYERS.length - 1 - index;
  if (camera === "top") return selected ? 14 : 0;
  const gap = camera === "exploded" ? 76 : 48;
  return reverseIdx * gap + (selected ? 20 : 0);
}

function computeStackTransform(camera: CameraPreset, tilt: { x: number; y: number }): string {
  if (camera === "top") return "rotateX(0deg) rotateZ(0deg)";
  const rx = 54 + tilt.y;
  const rz = -34 + tilt.x;
  return `rotateX(${rx.toFixed(1)}deg) rotateZ(${rz.toFixed(1)}deg)`;
}

function LayerInspectorPanel({ layer }: { readonly layer: Engine3DLayer }) {
  const items = ENGINE_CATALOG_ITEMS.filter((item) => item.category === layer.id);
  const style = TONE_STYLES[layer.accentTone];

  return (
    <div className="rounded-inner border border-subtle bg-rail p-5 sm:p-6 flex flex-col justify-between gap-5">
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-subtle">
          <div className="min-w-0 flex-1 space-y-1">
            <div className={`font-mono text-[11px] font-medium ${style.tag}`}>{layer.layerNum}</div>
            <h3 className="font-display text-[20px] font-semibold text-ink-primary">
              {layer.title}
            </h3>
            <p className="text-[13.5px] text-ink-secondary leading-[1.55]">{layer.subtitle}</p>
          </div>
          {layer.activeInPublic ? (
            <span className="px-2.5 py-1 rounded-tag bg-status-verified-bg border border-status-verified-border text-[11.5px] font-medium text-status-verified-fg shrink-0">
              Public Active
            </span>
          ) : (
            <span className="untested-chip shrink-0">Disabled by default</span>
          )}
        </div>

        <ul className="space-y-2.5">
          {items.map((item) => (
            <li
              key={`${item.catalogId}-${item.adapter}`}
              className="rounded-control border border-subtle bg-code px-3.5 py-3 space-y-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13.5px] font-semibold text-ink-primary">{item.name}</span>
                <span className="font-mono text-[11px] text-ink-muted shrink-0">
                  {item.catalogId} · {item.adapter}
                </span>
              </div>
              <p className="text-[12.5px] text-ink-secondary leading-[1.5]">{item.summary}</p>
            </li>
          ))}
        </ul>
      </div>

      <div className="pt-3 border-t border-subtle flex flex-wrap items-center justify-between gap-2 text-[12px] text-ink-muted">
        <span>Click any 3D plane or tab to inspect its engines</span>
        <span className="font-mono text-[11px] text-ink-secondary">
          15 engine tracks · 16 catalog adapters · workers/engines/catalog.py
        </span>
      </div>
    </div>
  );
}

/** Interactive 3D Isometric Layered Engine Architecture replacing flat catalog grids. */
export function Engine3DShowcase() {
  const [selectedId, setSelectedId] = useState<LayerId>("security");
  const [camera, setCamera] = useState<CameraPreset>("isometric");
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  const selectedLayer =
    ENGINE_3D_LAYERS.find((layer) => layer.id === selectedId) ?? ENGINE_3D_LAYERS[0];

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (camera === "top" || e.pointerType === "touch") return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    setTilt({ x: nx * 7, y: -ny * 5 });
  }

  function resetCamera() {
    setCamera("isometric");
    setTilt({ x: 0, y: 0 });
  }

  return (
    <section
      id="engines"
      aria-labelledby="engines-3d-heading"
      className="py-16 lg:py-24 border-t border-subtle space-y-8 scroll-mt-20"
    >
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-2.5 max-w-[66ch]">
          <div className="section-label">3D execution stack</div>
          <h2
            id="engines-3d-heading"
            className="font-display text-[26px] sm:text-[34px] font-semibold text-ink-primary leading-[1.12] tracking-[-0.03em]"
          >
            Four layered audit planes in interactive 3D space.
          </h2>
          <p className="text-[15.5px] text-ink-secondary leading-[1.6]">
            Explore all 15 engine tracks (16 catalog adapters) arranged by execution plane. Rotate the camera perspective or click any 3D layer to inspect active adapters and disabled-by-default deep modules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-control bg-code border border-subtle shrink-0">
          {(Object.keys(CAMERA_LABELS) as CameraPreset[]).map((preset) => (
            <button
              key={preset}
              type="button"
              aria-pressed={camera === preset}
              onClick={() => setCamera(preset)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-tag text-[12px] font-medium min-h-[36px] transition-colors duration-quick ${
                camera === preset
                  ? "bg-interactive text-ink-primary border border-subtle"
                  : "text-ink-muted hover:text-ink-primary border border-transparent"
              }`}
            >
              {preset === "exploded" ? (
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Box className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{CAMERA_LABELS[preset]}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={resetCamera}
            aria-label="Reset 3D camera"
            className="inline-flex items-center justify-center w-9 h-9 min-w-[36px] min-h-[36px] shrink-0 rounded-tag text-ink-muted hover:text-ink-primary hover:bg-elevated transition-colors duration-quick"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Quick layer pill strip (especially crisp for touch & keyboard users) */}
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="3D Engine Layers">
        {ENGINE_3D_LAYERS.map((layer) => {
          const active = layer.id === selectedId;
          const tone = TONE_STYLES[layer.accentTone];
          return (
            <button
              key={layer.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedId(layer.id)}
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-control border text-[12.5px] font-medium min-h-[40px] transition-colors duration-quick ${
                active
                  ? "bg-sheet border-strong text-ink-primary"
                  : "bg-rail border-subtle text-ink-secondary hover:text-ink-primary hover:bg-elevated"
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${tone.dot}`} aria-hidden="true" />
              <span>{layer.shortLabel}</span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[52fr_48fr] gap-6 items-stretch">
        {/* Left: Interactive 3D Isometric Viewport */}
        <div
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setTilt({ x: 0, y: 0 })}
          className="relative rounded-outer border border-subtle bg-code overflow-hidden flex flex-col justify-between min-h-[380px] sm:min-h-[460px]"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 hero-blueprint-grid opacity-60"
          />

          <div className="relative z-10 px-4 py-3 border-b border-subtle bg-code-head/80 flex items-center justify-between gap-2 text-[11.5px] font-mono text-ink-muted">
            <span>3D ENGINE STACK · {CAMERA_LABELS[camera].toUpperCase()}</span>
            <span>
              {camera === "top"
                ? "RX 0.0° · RZ 0.0°"
                : `RX ${(54 + tilt.y).toFixed(1)}° · RZ ${(-34 + tilt.x).toFixed(1)}°`}
            </span>
          </div>

          <div className="relative z-10 flex-1 flex items-center justify-center p-4 sm:p-6 stage-3d-viewport">
            <div
              className={`stage-3d-stack relative ${
                camera === "top"
                  ? "w-full max-w-[420px] grid grid-cols-1 gap-3"
                  : "w-[235px] sm:w-[295px] h-[235px] sm:h-[295px] scale-[0.88] sm:scale-100"
              }`}
              style={{ transform: computeStackTransform(camera, tilt) }}
            >
              {/* Isometric Base Grid Floor */}
              {camera !== "top" && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-inner border border-subtle/60 bg-canvas/50"
                  style={{ transform: "translateZ(-24px)" }}
                />
              )}

              {ENGINE_3D_LAYERS.map((layer, index) => {
                const selected = layer.id === selectedId;
                const tone = TONE_STYLES[layer.accentTone];
                const zDepth = computePlaneZ(index, camera, selected);
                const layerItems = ENGINE_CATALOG_ITEMS.filter((i) => i.category === layer.id);

                return (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => setSelectedId(layer.id)}
                    aria-pressed={selected}
                    className={`layer-3d-plane text-left rounded-inner border-2 p-3.5 sm:p-4 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus ${
                      camera === "top" ? "relative w-full" : "absolute inset-0"
                    } ${
                      selected
                        ? `${tone.activeBorder} bg-elevated ${tone.glow}`
                        : `${tone.border} bg-sheet hover:bg-interactive`
                    }`}
                    style={{
                      transform:
                        camera === "top"
                          ? `translateZ(${zDepth}px)`
                          : `translateZ(${zDepth}px)${selected ? " translateY(-4px)" : ""}`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`font-mono text-[10.5px] font-medium ${tone.tag}`}>
                        {layer.layerNum}
                      </span>
                      <span className="font-mono text-[10px] text-ink-muted">
                        {layer.activeInPublic ? "PUBLIC" : "OFF"}
                      </span>
                    </div>
                    <div className="mt-1 font-display text-[14px] sm:text-[15.5px] font-semibold text-ink-primary">
                      {layer.title}
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {layerItems.map((item) => (
                        <span
                          key={`${item.catalogId}-${item.adapter}`}
                          className="px-1.5 py-0.5 rounded-tag bg-code/90 border border-subtle font-mono text-[10px] text-ink-secondary"
                        >
                          {item.adapter}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="relative z-10 px-4 py-2.5 border-t border-subtle bg-code-head/80 flex items-center justify-between gap-2 text-[11.5px] text-ink-muted">
            <span>Move pointer to tilt · Click any layer to focus</span>
            <span className="font-mono text-ink-secondary">{selectedLayer.layerNum}</span>
          </div>
        </div>

        {/* Right: Active Layer Detail Inspector */}
        <LayerInspectorPanel layer={selectedLayer} />
      </div>
    </section>
  );
}
