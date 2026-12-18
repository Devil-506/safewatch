# Real-sensor activity recognition benchmark

This independent SafeWatch research experiment uses the public UCI Human Activity Recognition Using Smartphones dataset (CC BY 4.0). It is **not** a replacement for the bundled BiLSTM or evidence of fall/crisis detection. The source cohort consists of 30 adults aged 19–48 performing six daily activities; smartphone placement differs from SafeWatch's wearable.

## Protocol

- Official split: 7,352 training windows (21 participants), 2,947 test windows (9 other participants). Assert zero participant overlap.
- Six inertial channels (total acceleration and body gyroscope), 50 Hz, 128 samples per window. Source signals were preprocessed by dataset authors.
- Six summary statistics per channel; standardization fitted on training data only.
- Compare most-frequent baseline and fixed logistic regression (no test-set hyperparameter tuning).
- Stress test with 0, 100, 300 and 600 ms of consecutive missing samples in the middle of each window. Missing values excluded from statistics; no invented sensor readings.
- Report balanced accuracy, macro-F1, confusion matrix and class-wise metrics. Record archive SHA-256 and software versions.

## Reproduce

```sh
python -m pip install -r research/requirements.txt
python -m unittest research.test_har_benchmark
python -m research.har_benchmark --output har-results.json
```

Use `--archive /path/to/download.zip` if the official server is unavailable. GitHub Actions uploads the results JSON for the exact source revision. ## Measured results (18 December 2026)

[Successful benchmark run and JSON artifact](https://github.com/Devil-506/safewatch/actions/runs/50263060930), revision `feb4430`.

| Central missing block | Coverage | Logistic regression balanced accuracy |
|---|---:|---:|
| 0 ms | 100% | 84.52% |
| 100 ms | 96.09% | 84.83% |
| 300 ms | 88.28% | 85.18% |
| 600 ms | 76.56% | 84.32% |

Four unit tests passed and the official participant-separated dataset completed successfully. These changes are descriptive, not evidence that removing samples improves classification. The dropout location is fixed at the window center, and the result cannot be generalized to missing-data mechanisms or fall detection. The complete artifact contains the baseline, macro-F1, per-class measures and confusion matrices.

## Citation

Reyes-Ortiz, J., Anguita, D., Ghio, A., Oneto, L., & Parra, X. (2013). Human Activity Recognition Using Smartphones [Dataset]. UCI Machine Learning Repository. https://doi.org/10.24432/C54S4K. [Dataset and license](https://archive.ics.uci.edu/dataset/240/human+activity+recognition+using+smartphones).

## Limits

No clinical or older-adult population validation, no falls or crisis labels, no real-time device deployment. The original v3 model remains fail-closed pending recovery of its training transformation; do not use this benchmark to enable it.
