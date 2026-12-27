import pathlib
import sqlite3
import sys
import unittest
from datetime import datetime
from unittest.mock import patch

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'background'))
import lamp


class LightHours(unittest.TestCase):
    def test_taipei_midnight_and_outage(self):
        db = sqlite3.connect(':memory:')
        self.addCleanup(db.close)
        for sql in sorted((ROOT / 'cloud/drizzle').glob('000[345]*.sql')):
            db.executescript(sql.read_text(encoding='utf8'))
        source = (ROOT / 'cloud/worker.mjs').read_text(encoding='utf8')
        self.assertIn(lamp.ACCRUE_HOURS, source)
        midnight = datetime.fromisoformat('2026-12-28T00:00:00+08:00').timestamp()
        for delta, mask in [(-8, 15), (-3, 255), (4, 128), (9, 0), (25, 255), (28, 0), (28, 0)]:
            with patch('lamp.time.time', return_value=midnight + delta):
                lamp.strips(db, dict(mask=mask), True)
        self.assertEqual(lamp.light_hours(db)['days'], [
            dict(day='2026-12-28', tracked=12, a=7, b=12),
            dict(day='2026-12-27', tracked=8, a=8, b=3)
        ])


if __name__ == '__main__':
    unittest.main()
