import { receiptTargetSize } from "./receipt-image-size";

export type OptimizableImageRef = {
  width: number;
  height: number;
  release(): void;
};

export type ReceiptImageManipulatorContext<T extends OptimizableImageRef> = {
  render(): Promise<T>;
  resize(size: { width: number; height: number }): void;
  release(): void;
};

/**
 * Compresses any receipt image to JPEG (resizing only when the long edge exceeds
 * RECEIPT_IMAGE_MAX_SIDE) and guarantees every native ImageRef + context is released.
 */
export async function optimizeReceiptImageWithContext<T extends OptimizableImageRef>(
  context: ReceiptImageManipulatorContext<T>,
  save: (image: T) => Promise<{ uri: string }>,
  copyOutput: (uri: string) => Promise<void>,
  discard: (uri: string) => void,
): Promise<void> {
  let original: T | undefined;
  let resized: T | undefined;
  let outputUri: string | undefined;
  try {
    original = await context.render();
    if (!Number.isFinite(original.width) || !Number.isFinite(original.height) || original.width <= 0 || original.height <= 0) {
      throw new Error("Invalid receipt image dimensions");
    }
    const size = receiptTargetSize(original.width, original.height);
    if (size) {
      context.resize(size);
      resized = await context.render();
    }
    const selected = resized ?? original;
    const saved = await save(selected);
    outputUri = saved.uri;
    await copyOutput(saved.uri);
  } finally {
    // Release every SharedObject independently so one failure never leaks the others.
    try { resized?.release(); } catch { /* Continue releasing remaining native handles. */ }
    try { original?.release(); } catch { /* Continue releasing remaining native handles. */ }
    try { context.release(); } catch { /* Preserve the primary operation result. */ }
    if (outputUri) {
      try { discard(outputUri); } catch { /* Temporary manipulator cache cleanup is best effort. */ }
    }
  }
}
