import torch
import torch.nn as nn

from graph_layer import GraphConvLayer
from lstm_model import LSTMModel


class STGNNModel(nn.Module):
    """Spatio-Temporal Graph Neural Network.

    Combines graph convolution (spatial) with LSTM (temporal) to capture
    both spatial relationships between samples and temporal patterns.

    Flow:
        1. For each timestep, apply GraphConvLayer using adjacency matrix A.
        2. Pass the graph-convolved sequence through an LSTM.
        3. Output prediction from the LSTM's final hidden state.

    Args:
        input_size:    Number of input features per timestep.
        gcn_out:       Number of output features from graph convolution.
        hidden_size:   LSTM hidden units (default 64).
        num_layers:    Number of stacked LSTM layers (default 1).
        output_size:   Prediction output size (default 1).
    """

    def __init__(self, input_size, gcn_out=None, hidden_size=64,
                 num_layers=1, output_size=1):
        super(STGNNModel, self).__init__()

        if gcn_out is None:
            gcn_out = input_size  # preserve feature dimensionality

        # Spatial layer: graph convolution
        self.gcn = GraphConvLayer(in_features=input_size, out_features=gcn_out)

        # Temporal layer: LSTM
        self.lstm = LSTMModel(
            input_size=gcn_out,
            hidden_size=hidden_size,
            num_layers=num_layers,
            output_size=output_size,
        )

    def forward(self, X, A):
        """Forward pass.

        Args:
            X: Tensor of shape (batch, timesteps, features).
            A: Tensor of shape (batch, batch) — adjacency matrix.

        Returns:
            Tensor of shape (batch, output_size).
        """
        batch, timesteps, features = X.shape

        # --- Step 1: Apply graph convolution per timestep ---
        gcn_outputs = []
        for t in range(timesteps):
            # Extract features at timestep t for all samples
            X_t = X[:, t, :]       # (batch, features)

            # Graph convolution: aggregate spatial neighbours
            H_t = self.gcn(X_t, A) # (batch, gcn_out)
            gcn_outputs.append(H_t)

        # Stack back into sequence: (batch, timesteps, gcn_out)
        X_gcn = torch.stack(gcn_outputs, dim=1)

        # --- Step 2: Pass through LSTM ---
        output = self.lstm(X_gcn)  # (batch, output_size)

        return output
