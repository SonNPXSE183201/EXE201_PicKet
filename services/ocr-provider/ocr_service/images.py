"""Bounded image decoding shared by the private OCR endpoint and tests."""
from io import BytesIO
import numpy as np
from PIL import Image, ImageOps


def decode_receipt_image(data: bytes, max_pixels: int, max_side: int = 0) -> tuple[np.ndarray, float]:
    """Return a BGR array and the factor that maps its coordinates back to the original image.

    Phone photos are often 3000-4000 px tall (12 MP); detection time and memory grows with pixel count, so the
    long side is capped at ``max_side`` (0 keeps the original size).
    """
    with Image.open(BytesIO(data)) as image:
        if image.width * image.height > max_pixels:
            raise ValueError("IMAGE_TOO_LARGE")
        original_long_side = max(image.size)
        if max_side > 0 and image.format == "JPEG" and original_long_side >= max_side * 2:
            # Let the JPEG decoder skip DCT detail (1/2, 1/4, ...): far less memory and time.
            image.draft("RGB", (max_side, max_side))
        image.load()
        rgb = ImageOps.exif_transpose(image).convert("RGB")
        if max_side > 0 and max(rgb.size) > max_side:
            rgb.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
        scale = original_long_side / max(rgb.size)
        # PaddleOCR expects BGR, not RGB. No lossy re-encoding is needed.
        return np.asarray(rgb)[:, :, ::-1].copy(), scale
