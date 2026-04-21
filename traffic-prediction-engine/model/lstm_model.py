import torch
import torch.nn as nn


class LSTMModel(nn.Module):
    """LSTM-based temporal prediction model for traffic congestion forecasting.

    Args:
        input_size:  Number of input features per timestep.
        hidden_size: Number of hidden units in the LSTM (default 64).
        num_layers:  Number of stacked LSTM layers (default 1).
        output_size: Number of output values to predict (default 1).
    """

    def __init__(self, input_size, hidden_size=64, num_layers=1, output_size=1):
        super(LSTMModel, self).__init__()

        self.hidden_size = hidden_size
        self.num_layers = num_layers

        # LSTM layer
        self.lstm = nn.LSTM(
            input_size=input_size,
            hidden_size=hidden_size,
            num_layers=num_layers,
            batch_first=True,
        )

        # Fully connected output layer
        self.fc = nn.Linear(hidden_size, output_size)

    def forward(self, x):
        """Forward pass.

        Args:
            x: Tensor of shape (batch, timesteps, features).

        Returns:
            Tensor of shape (batch, output_size).
        """
        # lstm_out shape: (batch, timesteps, hidden_size)
        lstm_out, _ = self.lstm(x)

        # Take the output of the last timestep
        last_timestep = lstm_out[:, -1, :]  # (batch, hidden_size)

        # Pass through fully connected layer
        output = self.fc(last_timestep)  # (batch, output_size)

        return output
