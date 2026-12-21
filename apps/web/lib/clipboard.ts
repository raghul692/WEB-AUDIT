export interface CopyResult {
  readonly ok: boolean;
  readonly message: string;
}

export const COPY_FAILED_MESSAGE = "Copy failed — select manually";

/**
 * Clipboard copy helper that never throws on permission denial, insecure contexts,
 * or unsupported browsers. Callers should surface `result.message` when `!result.ok`.
 */
export async function copyTextSafe(text: string): Promise<CopyResult> {
  if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
    return { ok: false, message: COPY_FAILED_MESSAGE };
  }
  try {
    await navigator.clipboard.writeText(text);
    return { ok: true, message: "Copied" };
  } catch {
    return { ok: false, message: COPY_FAILED_MESSAGE };
  }
}
