import unittest
import numpy as np
from research.har_benchmark import features, metrics
class TestHAR(unittest.TestCase):
    def test_constant_channels(self):
        x=np.ones((2,128,6))
        f=features(x)
        self.assertEqual(f.shape,(2,36))
        np.testing.assert_array_equal(f[:,0:6],1)
        np.testing.assert_array_equal(f[:,6:12],0)
    def test_missing_block(self):
        x=np.ones((2,128,6))
        x[:,50:65,:]=np.nan
        np.testing.assert_array_equal(features(x),features(np.ones((2,128,6))))
    def test_invalid(self):
        for x in (np.zeros((2,128,5)),np.full((1,128,6),np.nan),np.full((1,128,6),np.inf)):
            with self.assertRaises(ValueError): features(x)
    def test_metrics(self):
        report=metrics(np.arange(1,7),np.arange(1,7))
        self.assertEqual(report["balanced_accuracy"],1)
        self.assertEqual(report["macro_f1"],1)
        self.assertEqual(np.trace(report["confusion_matrix"]),6)
