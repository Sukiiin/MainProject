import os
import sys
import torch
import joblib

# Add project root so we can import the model class
base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if base_dir not in sys.path:
    sys.path.append(base_dir)

from model.lstm_model import LSTMModel


def load_model(model_path, input_size, hidden_size=64, num_layers=1, output_size=1):
    """Load a trained LSTM model from disk and set it to eval mode.

    Args:
        model_path:  Path to the saved .pth state dict.
        input_size:  Number of input features (must match training).
        hidden_size: Hidden units used during training (default 64).
        num_layers:  LSTM layers used during training (default 1).
        output_size: Output dimensions (default 1).

    Returns:
        LSTMModel in eval mode.
    """
    model = LSTMModel(
        input_size=input_size,
        hidden_size=hidden_size,
        num_layers=num_layers,
        output_size=output_size,
    )
    model.load_state_dict(torch.load(model_path, weights_only=True))
    model.eval()
    return model


def load_scaler(path):
    """Load a saved scikit-learn scaler from a .pkl file.

    Args:
        path: Path to the scaler pickle file.

    Returns:
        Fitted scaler object.
    """
    return joblib.load(path)
