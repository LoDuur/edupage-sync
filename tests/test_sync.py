import sys
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import sync


def version(text, datefrom):
    return {"text": text, "datefrom": datefrom}


class VersionWeekTest(unittest.TestCase):
    def test_label_week_is_used(self):
        self.assertEqual(sync.version_week(version("30.11.2026.-04.12.2026. (28. 11. 2026 - 30. 06. 2027)", "2026-11-28")), date(2026, 11, 30))

    def test_label_before_valid_from_falls_back_to_valid_from(self):
        self.assertEqual(sync.version_week(version("04.12.2026.-08.12.2026. (05. 12. 2026 - 30. 06. 2027)", "2026-12-05")), date(2026, 12, 7))

    def test_label_published_days_before_week(self):
        self.assertEqual(sync.version_week(version("15.10.2018.-19.10.2018. (12. 10. 2018 - 30. 06. 2019)", "2018-10-12")), date(2018, 10, 15))

    def test_midweek_school_start(self):
        self.assertEqual(sync.version_week(version("01.09.2026.- 04.09.2026.", "2026-09-01")), date(2026, 8, 31))

    def test_no_label_weekend_rolls_to_next_monday(self):
        self.assertEqual(sync.version_week(version("", "2026-12-06")), date(2026, 12, 7))

    def test_no_label_weekday(self):
        self.assertEqual(sync.version_week(version("", "2026-12-09")), date(2026, 12, 7))


if __name__ == "__main__":
    unittest.main()
