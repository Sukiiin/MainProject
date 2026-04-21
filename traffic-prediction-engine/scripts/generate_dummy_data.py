import os
import numpy as np
import pandas as pd
from datetime import datetime, timedelta

# Project paths
base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
data_dir = os.path.join(base_dir, "data")

NUM_ROWS = 200
np.random.seed(42)


def generate_dummy_data():
    # Sequential timestamps starting from a fixed point, 5-minute intervals
    start_time = datetime(2025, 1, 1, 6, 0, 0)
    timestamps = [start_time + timedelta(minutes=5 * i) for i in range(NUM_ROWS)]

    # Random columns
    distance_meters = np.random.randint(1000, 10001, size=NUM_ROWS)
    duration_seconds = np.random.randint(300, 1801, size=NUM_ROWS)
    traffic_delay_seconds = np.random.randint(0, 601, size=NUM_ROWS)

    # Ensure noTrafficDurationSeconds is always positive
    # If delay >= duration, clamp delay to duration - 1
    traffic_delay_seconds = np.minimum(traffic_delay_seconds, duration_seconds - 1)

    no_traffic_duration = duration_seconds - traffic_delay_seconds

    # Congestion ratio
    congestion_ratio = traffic_delay_seconds / no_traffic_duration

    df = pd.DataFrame({
        "timestamp": timestamps,
        "distanceMeters": distance_meters,
        "durationSeconds": duration_seconds,
        "trafficDelaySeconds": traffic_delay_seconds,
        "noTrafficDurationSeconds": no_traffic_duration,
        "congestionRatio": np.round(congestion_ratio, 4),
    })

    # Save
    os.makedirs(data_dir, exist_ok=True)
    output_path = os.path.join(data_dir, "traffic_dataset.csv")
    df.to_csv(output_path, index=False)
    print(f"Generated {NUM_ROWS} rows of dummy data.")
    print(f"Saved to {output_path}")
    print(f"\nSample:\n{df.head()}")


if __name__ == "__main__":
    generate_dummy_data()
