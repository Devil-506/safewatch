import unittest
from quality import analyze, replay


class SignalTest(unittest.TestCase):
    def test_complete(self):
        self.assertEqual(analyze(replay(0))["peak_loss"], 0)

    def test_missing_is_not_zero(self):
        rows = replay(300)
        self.assertEqual(sum(x is None for _, _, x in rows), 15)
        self.assertEqual(analyze(rows)["coverage"], .97)
        self.assertGreater(analyze(rows)["peak_loss"], .7)

    def test_invalid_gap(self):
        for n in (-20, 13, 2100):
            with self.assertRaises(ValueError):
                replay(n)
