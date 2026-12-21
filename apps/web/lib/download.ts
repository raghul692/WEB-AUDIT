/**
 * Triggers a browser Blob download and defers `URL.revokeObjectURL` by 1000ms
 * so Firefox and WebKit finish consuming the object URL before revocation.
 */
export function downloadBlobSafe(blob: Blob, filename: string, revokeDelayMs = 1000): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, revokeDelayMs);
}

export function downloadTextSafe(
  content: string,
  filename: string,
  mimeType = "text/plain;charset=utf-8"
): void {
  const blob = new Blob([content], { type: mimeType });
  downloadBlobSafe(blob, filename);
}
