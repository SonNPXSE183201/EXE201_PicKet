import unittest
from io import BytesIO
from PIL import Image
from ocr_service.images import decode_receipt_image


def encode(image, fmt, **kwargs):
    stream = BytesIO()
    image.save(stream, format=fmt, **kwargs)
    return stream.getvalue()


class ImagesTest(unittest.TestCase):
    def test_exif_rotation_is_applied_before_recognition(self):
        image = Image.new("RGB", (12, 8), (255, 0, 0))
        exif = image.getexif(); exif[274] = 6
        result, scale = decode_receipt_image(encode(image, "JPEG", exif=exif), 1000)
        self.assertEqual(result.shape, (12, 8, 3))
        self.assertEqual(scale, 1)
        self.assertGreater(int(result[0, 0, 2]), 240)
        self.assertLess(int(result[0, 0, 0]), 10)

    def test_pixel_limit_is_checked(self):
        with self.assertRaises(ValueError):
            decode_receipt_image(encode(Image.new("RGB", (12, 8)), "PNG"), 95)

    def test_invalid_image_rejected(self):
        with self.assertRaises((ValueError, OSError)):
            decode_receipt_image(b"invalid", 1000)

    def test_long_side_is_capped_and_scale_maps_back(self):
        result, scale = decode_receipt_image(encode(Image.new("RGB", (400, 1000)), "PNG"), 10**6, 500)
        self.assertEqual(result.shape[:2], (500, 200))
        self.assertAlmostEqual(scale, 2.0)

    def test_large_jpeg_uses_draft_decode_and_keeps_scale(self):
        data = encode(Image.new("RGB", (1200, 3000), (255, 255, 255)), "JPEG")
        result, scale = decode_receipt_image(data, 10**7, 600)
        self.assertEqual(max(result.shape[:2]), 600)
        self.assertAlmostEqual(scale, 5.0)

    def test_rotated_jpeg_scale_uses_original_long_side(self):
        image = Image.new("RGB", (3000, 1200), (255, 255, 255))
        exif = image.getexif(); exif[274] = 6
        result, scale = decode_receipt_image(encode(image, "JPEG", exif=exif), 10**7, 600)
        self.assertEqual(result.shape[:2], (600, 240))
        self.assertAlmostEqual(scale, 5.0)

    def test_small_image_is_untouched(self):
        result, scale = decode_receipt_image(encode(Image.new("RGB", (300, 200)), "PNG"), 10**6, 1600)
        self.assertEqual(result.shape[:2], (200, 300))
        self.assertEqual(scale, 1)
