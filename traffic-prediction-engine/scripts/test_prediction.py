import os
import sys
import numpy as np

# Add project root to path
base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if base_dir not in sys.path:
    sys.path.append(base_dir)

from model.predict import predict


def main():
    # Load test data
    x_path = os.path.join(base_dir, "data", "X_test.npy")
    if not os.path.exists(x_path):
        print("ERROR: X_test.npy not found. Run preprocess.py first.")
        return

    X_test = np.load(x_path)
    print(f"Loaded X_test with shape: {X_test.shape}")

    # Take the first sample sequence
    sample = X_test[0]  # shape: (timesteps, features)
    print(f"Sample sequence shape: {sample.shape}")
    print(f"Sample values:\n{sample}\n")

    # Run prediction
    result = predict(sample)

    # Validate output
    assert isinstance(result, float), f"Expected float, got {type(result)}"
    assert not np.isnan(result), "Prediction returned NaN"
    assert not np.isinf(result), "Prediction returned Inf"

    print(f"Predicted trafficDelaySeconds: {result:.4f}")
    print("Test PASSED — prediction returned a valid number.")


if __name__ == "__main__":
    main()
