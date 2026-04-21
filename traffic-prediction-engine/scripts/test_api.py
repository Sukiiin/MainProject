import os
import sys
import json
import numpy as np
from urllib.request import Request, urlopen
from urllib.error import URLError

# Project paths
base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
data_dir = os.path.join(base_dir, "data")

API_URL = "http://localhost:8000/predict"


def main():
    # Load test data
    x_path = os.path.join(data_dir, "X_test.npy")
    if not os.path.exists(x_path):
        print("ERROR: X_test.npy not found. Run preprocess.py first.")
        return

    X_test = np.load(x_path)
    print(f"Loaded X_test with shape: {X_test.shape}")

    # Take the first sample
    sample = X_test[0]  # (timesteps, features)
    print(f"Sample shape: {sample.shape}")

    # Build request payload
    payload = {"sequence": sample.tolist()}
    body = json.dumps(payload).encode("utf-8")

    req = Request(
        API_URL,
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    # Send request
    try:
        with urlopen(req) as resp:
            result = json.loads(resp.read().decode("utf-8"))
    except URLError as e:
        print(f"ERROR: Could not reach API at {API_URL}")
        print(f"       Is the server running?  ({e})")
        return

    print(f"\nAPI Response: {json.dumps(result, indent=2)}")

    # Validate
    predicted = result.get("predictedTraffic")
    if predicted is not None:
        print(f"\nPredicted trafficDelaySeconds: {predicted}")
        print("Test PASSED — API returned a valid prediction.")
    else:
        print("\nWARNING: API returned null prediction.")


if __name__ == "__main__":
    main()
