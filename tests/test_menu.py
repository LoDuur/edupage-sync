import json
import sys
import tempfile
import unittest
from datetime import date, datetime
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import menu

DAY = date(2026, 12, 4)


class DatePatternTest(unittest.TestCase):
    def test_matches_short_and_long_year(self):
        pattern = menu.date_pattern(DAY)
        self.assertTrue(pattern.search("Pusdienu piedāvājums un ēdienkarte 04.12.26."))
        self.assertTrue(pattern.search("ēdienkarte 04.12.2026"))

    def test_rejects_other_days(self):
        pattern = menu.date_pattern(DAY)
        self.assertFalse(pattern.search("ēdienkarte 14.12.26."))
        self.assertFalse(pattern.search("ēdienkarte 03.12.26."))


class IsNeededTest(unittest.TestCase):
    def test_weekday_morning_without_entry(self):
        self.assertTrue(menu.is_needed(datetime(2026, 12, 4, 8, 30), {"items": []}))

    def test_not_needed_when_saved_weekend_or_afternoon(self):
        self.assertFalse(menu.is_needed(datetime(2026, 12, 4, 8, 30), {"items": [{"date": "2026-12-04"}]}))
        self.assertFalse(menu.is_needed(datetime(2026, 12, 5, 8, 30), {"items": []}))
        self.assertFalse(menu.is_needed(datetime(2026, 12, 4, 14, 0), {"items": []}))


class SaveMenuTest(unittest.TestCase):
    def test_saves_newest_first_and_prunes_old_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            menu_file = Path(tmp) / "menu.json"
            image_dir = Path(tmp) / "menu"
            image_dir.mkdir()
            old_items = [{"date": f"2026-11-{d:02d}", "image": f"menu/2026-11-{d:02d}.jpg"} for d in range(30, 20, -1)]
            for item in old_items:
                (Path(tmp) / item["image"]).write_bytes(b"x")
            with mock.patch.object(menu, "MENU_FILE", menu_file):
                menu.save_menu({"source": "s", "items": old_items}, DAY, b"jpeg", ".jpg")
            saved = json.loads(menu_file.read_text())
            self.assertEqual(saved["items"][0], {"date": "2026-12-04", "image": "menu/2026-12-04.jpg"})
            self.assertEqual(len(saved["items"]), menu.KEEP_ITEMS)
            self.assertEqual(saved["source"], "s")
            self.assertFalse((image_dir / "2026-11-21.jpg").exists())
            self.assertTrue((image_dir / "2026-11-22.jpg").exists())
            self.assertEqual((image_dir / "2026-12-04.jpg").read_bytes(), b"jpeg")


if __name__ == "__main__":
    unittest.main()
