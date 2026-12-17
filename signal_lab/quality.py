"""Reproduce the educational signal loss experiment without a wearable device."""
import argparse
import csv
import math
from pathlib import Path


def replay(gap_ms):
    if not isinstance(gap_ms, int) or not 0 <= gap_ms <= 2000 or gap_ms % 20:
        raise ValueError("Use a multiple of 20 milliseconds from 0 to 2000.")
    count = gap_ms // 20
    start = 250 - count // 2
    rows = []
    for i in range(500):
        t = i / 50
        value = (1.2 * math.sin(2 * math.pi * 1.6 * t)
                 + .3 * math.cos(2 * math.pi * 4 * t)
                 + 7 * math.exp(-((t - 5) / .09)**2))
        rows.append((t, value, None if start <= i < start + count else value))
    return rows


def analyze(rows):
    values = [abs(x) for _, _, x in rows if x is not None]
    if not values:
        raise ValueError("No samples received")
    reference = max(abs(x) for _, x, _ in rows)
    if reference == 0:
        raise ValueError("Zero reference peak")
    return {"coverage": len(values) / len(rows), "reference_peak": reference,
            "received_peak": max(values), "peak_loss": 1 - max(values) / reference}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--gap-ms", type=int, default=300)
    parser.add_argument("--csv", type=Path)
    args = parser.parse_args()
    samples = replay(args.gap_ms)
    print(analyze(samples))
    if args.csv:
        with args.csv.open("x", newline="") as output:
            writer = csv.writer(output)
            writer.writerow(["time_s", "reference_m_s2", "received_m_s2"])
            writer.writerows(samples)
