"""Synthetic request checks. Mocks model and scaler; does not load model artifacts or call remote services."""
import json
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

import numpy as np
from fastapi import HTTPException
from pydantic import ValidationError

import main

CONFIG = json.loads(Path(__file__).with_name("safewatch_v3_config.json").read_text())


def reading(ax=1):
    return main.SensorReading(ax=ax, ay=0, az=0, gx=0, gy=0, gz=0, hour=12)


class ModelContractTests(unittest.TestCase):
    def setUp(self):
        self.scaler = Mock()
        self.model = Mock()
        self.scaler.transform.side_effect = lambda arr: arr
        self.model.predict.return_value = np.array([[0.1]])
        patcher = patch.multiple(main, scaler=self.scaler, model=self.model, config=CONFIG)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_empty_window(self):
        with self.assertRaises(ValidationError):
            main.WindowRequest(readings=[])

    def test_bundled_model_requires_missing_feature(self):
        self.assertEqual(CONFIG["feature_names"][18], "acc_cv")
        self.assertEqual(main.health()["status"], "feature_schema_mismatch")
        with self.assertRaises(HTTPException) as error:
            main.predict_window(main.WindowRequest(readings=[reading()]))
        self.assertEqual(error.exception.status_code, 503)
        self.scaler.transform.assert_not_called()
        self.model.predict.assert_not_called()

    def test_reordered_features(self):
        with patch.dict(CONFIG, n_features=47, feature_names=main.FEATURE_NAMES_V2[::-1]):
            with self.assertRaises(HTTPException):
                main.predict_window(main.WindowRequest(readings=[reading()]))
            self.scaler.transform.assert_not_called()

    def test_matching_schema_and_short_window(self):
        with patch.dict(CONFIG, n_features=47, feature_names=main.FEATURE_NAMES_V2):
            self.assertEqual(main.health()["status"], "ok")
            main.predict_window(main.WindowRequest(readings=[reading(), reading(2)]))
            rows = self.scaler.transform.call_args.args[0]
            self.assertEqual(rows.shape, (10, 47))
            np.testing.assert_array_equal(rows[:, 0], [1] * 9 + [2])
            np.testing.assert_array_equal(rows[:, 18], np.zeros(10))
