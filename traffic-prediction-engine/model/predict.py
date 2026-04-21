import os
import sys
import numpy as np
import torch

# Add project root to path
base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if base_dir not in sys.path:
    sys.path.append(base_dir)

from utils.model_loader import load_model, load_scaler

# Default paths
MODEL_PATH = os.path.join(base_dir, "model", "lstm_model.pth")
SCALER_PATH = os.path.join(base_dir, "data", "scaler.pkl")

# Columns the scaler was fitted on (same order as in preprocess.py)
SCALER_COLS = ["trafficDelaySeconds", "durationSeconds"]
TARGET_COL_IDX = SCALER_COLS.index("trafficDelaySeconds")  # 0
EXPECTED_TIMESTEPS = 5


def validate_sequence(sequence, expected_features=None):
    """Validate that a sequence is suitable for prediction.

    Checks:
        - Sequence length equals EXPECTED_TIMESTEPS (5).
        - Feature count matches expected_features (if provided).
        - No missing (NaN) or infinite values.

    Args:
        sequence:          numpy array of shape (timesteps, features).
        expected_features: Expected number of feature columns (optional).

    Raises:
        ValueError: If any validation check fails.
    """
    if sequence.ndim != 2:
        raise ValueError(
            f"Sequence must be 2D (timesteps, features), got {sequence.ndim}D."
        )

    timesteps, features = sequence.shape

    if timesteps != EXPECTED_TIMESTEPS:
        raise ValueError(
            f"Sequence length must be {EXPECTED_TIMESTEPS}, got {timesteps}."
        )

    if expected_features is not None and features != expected_features:
        raise ValueError(
            f"Expected {expected_features} features, got {features}."
        )

    if np.isnan(sequence).any():
        raise ValueError("Sequence contains NaN values.")

    if np.isinf(sequence).any():
        raise ValueError("Sequence contains infinite values.")


def predict(sequence, model=None, scaler=None, input_size=None):
    """Predict the next trafficDelaySeconds from a recent traffic sequence.

    Args:
        sequence: list or numpy array of shape (timesteps, features).
                  Features must be in the same order used during training.
        model:    Pre-loaded LSTMModel (optional; loaded from disk if None).
        scaler:   Pre-loaded MinMaxScaler (optional; loaded from disk if None).
        input_size: Number of features (required if model is None).

    Returns:
        float — predicted trafficDelaySeconds in original scale.

    Raises:
        ValueError: If the input sequence fails validation.
    """
    sequence = np.array(sequence, dtype=np.float32)

    # Validate input before proceeding
    validate_sequence(sequence, expected_features=input_size)

    if scaler is None:
        scaler = load_scaler(SCALER_PATH)

    if model is None:
        if input_size is None:
            input_size = sequence.shape[1]
        model = load_model(MODEL_PATH, input_size=input_size)

    # --- Normalize the scaler columns in the input sequence ---
    # The scaler was fitted on [trafficDelaySeconds, durationSeconds].
    # These correspond to specific column indices in the feature array.
    # We normalise them in-place on a copy so the caller's data is untouched.
    seq = sequence.copy()

    # Build a (timesteps, 2) slice for the scaler columns and transform
    scaler_slice = seq[:, :len(SCALER_COLS)]
    seq[:, :len(SCALER_COLS)] = scaler.transform(scaler_slice)

    # --- Convert to tensor: (1, timesteps, features) ---
    tensor = torch.tensor(seq, dtype=torch.float32).unsqueeze(0)

    # --- Run inference ---
    model.eval()
    with torch.no_grad():
        prediction = model(tensor)

    pred_value = prediction.item()

    # --- Inverse-transform the predicted trafficDelaySeconds ---
    # Create a dummy row matching the scaler's expected shape (1, 2)
    dummy = np.zeros((1, len(SCALER_COLS)))
    dummy[0, TARGET_COL_IDX] = pred_value
    inverse = scaler.inverse_transform(dummy)
    result = inverse[0, TARGET_COL_IDX]

    return float(result)


if __name__ == "__main__":
    # Quick smoke test with random data matching expected shape
    from model.preprocess import WINDOW_SIZE

    # Load a saved X to determine feature count
    x_path = os.path.join(base_dir, "data", "X_test.npy")
    if os.path.exists(x_path):
        X_test = np.load(x_path)
        sample = X_test[0]  # shape: (WINDOW_SIZE, features)
        result = predict(sample)
        print(f"Predicted trafficDelaySeconds: {result:.2f}")
    else:
        print("No test data found. Run preprocess.py first.")
