import { File } from "expo-file-system";
import { RECEIPT_IMAGE_QUALITY, shouldOptimizeReceiptImage } from "./receipt-image-size";
import { optimizeReceiptImageWithContext } from "./receipt-image-optimize-render";

/**
 * Writes the receipt photo kept for upload/viewing into `target`.
 * OCR has already read the full-resolution capture; every format (jpg/png/webp/
 * extensionless) is compressed to JPEG (max 1600px long edge, quality 0.7).
 * Returns true when compressed to JPEG; falls back to an exact copy of the
 * original and returns false only if manipulation truly fails.
 */
export async function copyOptimizedReceiptImage(sourceUri: string, target: File): Promise<boolean> {
  if (shouldOptimizeReceiptImage(sourceUri)) {
    try {
      const { ImageManipulator, SaveFormat } = await import("expo-image-manipulator");
      const context = ImageManipulator.manipulate(sourceUri);
      await optimizeReceiptImageWithContext(
        {
          render: () => context.renderAsync(),
          resize: (size) => { context.resize(size); },
          release: () => { context.release(); },
        },
        (image) => image.saveAsync({ format: SaveFormat.JPEG, compress: RECEIPT_IMAGE_QUALITY }),
        async (savedUri) => {
          const output = new File(savedUri);
          await output.copy(target);
        },
        (savedUri) => {
          if (savedUri !== sourceUri) {
            const output = new File(savedUri);
            if (output.exists) output.delete();
          }
        },
      );
      return true;
    } catch {
      /* Keep the original photo only when manipulation truly fails. */
    }
  }
  await new File(sourceUri).copy(target);
  return false;
}
