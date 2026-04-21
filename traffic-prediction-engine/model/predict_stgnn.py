import os
import sys
import numpy as np
import torch
import joblib

# Project paths
base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if base_dir not in sys.path:
    sys.path.append(base_dir)

from model.stgnn_model import STGNNModel
from utils.graph_builder import build_adjacency_matrix

# Default paths
MODEL_PATH = os.path.join(base_dir, "model", "stgnn_model.pth")
SCALER_PATH = os.path.join(base_dir, "data", "scaler.pkl")

# Scaler columns (same order as preprocess.py)
SCALER_COLS = ["trafficDelaySeconds", "durationSeconds"]
TARGET_COL_IDX = SCALER_COLS.index("trafficDelaySeconds")  # 0

EXPECTED_TIMESTEPS = 5


def load_stgnn_model(model_path, input_size, hidden_size=64):
    """Load a trained ST-GNN model from disk."""
    model = STGNNModel(input_size=input_size, hidden_size=hidden_size)
    model.load_state_dict(torch.load(model_path, weights_only=True))
    model.eval()
    return model


def predict_stgnn(X, model=None, scaler=None, input_size=None):
    """Predict trafficDelaySeconds using the ST-GNN model.

    Args:
        X:          numpy array of shape (samples, timesteps, features).
                    Can be a single sample (1, timesteps, features) or a batch.
        model:      Pre-loaded STGNNModel (optional; loaded from disk if None).
        scaler:     Pre-loaded MinMaxScaler (optional; loaded from disk if None).
        input_size: Number of features (required if model is None).

    Returns:
        numpy array of predicted trafficDelaySeconds values in original scale.
    """
    X = np.array(X, dtype=np.float32)

    # Handle single sample: (timesteps, features) → (1, timesteps, features)
    if X.ndim == 2:
        X = X[np.newaxis, :]

    # Validate
    if X.shape[1] != EXPECTED_TIMESTEPS:
        raise ValueError(
            f"Expected {EXPECTED_TIMESTEPS} timesteps, got {X.shape[1]}."
        )
    if np.isnan(X).any() or np.isinf(X).any():
        raise ValueError("Input contains NaN or Inf values.")

    if scaler is None:
        scaler = joblib.load(SCALER_PATH)

    if model is None:
        if input_size is None:
            input_size = X.shape[2]
        model = load_stgnn_model(MODEL_PATH, input_size=input_size)

    # Build adjacency matrix for the input batch
    A = build_adjacency_matrix(X)
    A_tensor = torch.tensor(A, dtype=torch.float32)

    # Convert to tensor
    X_tensor = torch.tensor(X, dtype=torch.float32)

    # Run inference
    model.eval()
    with torch.no_grad():
        predictions = model(X_tensor, A_tensor)

    # Inverse-transform each prediction
    pred_values = predictions.numpy().flatten()
    results = []
    for val in pred_values:
        dummy = np.zeros((1, len(SCALER_COLS)))
        dummy[0, TARGET_COL_IDX] = val
        inverse = scaler.inverse_transform(dummy)
        results.append(float(inverse[0, TARGET_COL_IDX]))

    return results


if __name__ == "__main__":
    # Smoke test with test data
    x_path = os.path.join(base_dir, "data", "X_test.npy")
    if os.path.exists(x_path):
        X_test = np.load(x_path)
        print(f"Loaded X_test with shape: {X_test.shape}")

        # Predict on first 5 samples
        batch = X_test[:5]
        results = predict_stgnn(batch)

        print(f"\nPredictions (trafficDelaySeconds):")
        for i, val in enumerate(results):
            print(f"  Sample {i}: {val:.2f}")
    else:
        print("X_test.npy not found. Run preprocess.py first.")
