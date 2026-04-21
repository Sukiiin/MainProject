import os
import numpy as np
import torch
import torch.nn as nn

# Project paths
base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
data_dir = os.path.join(base_dir, "data")
model_dir = os.path.dirname(os.path.abspath(__file__))

# Import the LSTM model
from lstm_model import LSTMModel


def train():
    # Load training data
    X_train = np.load(os.path.join(data_dir, "X_train.npy"))
    y_train = np.load(os.path.join(data_dir, "y_train.npy"))

    # Convert to PyTorch tensors
    X_train_tensor = torch.tensor(X_train, dtype=torch.float32)
    y_train_tensor = torch.tensor(y_train, dtype=torch.float32)

    # Initialize model
    input_size = X_train.shape[2]  # number of features
    model = LSTMModel(input_size=input_size, hidden_size=64)

    # Loss function and optimizer
    criterion = nn.MSELoss()
    optimizer = torch.optim.Adam(model.parameters(), lr=0.001)

    # Training loop
    epochs = 20
    for epoch in range(epochs):
        model.train()

        # Forward pass
        output = model(X_train_tensor)
        loss = criterion(output, y_train_tensor)

        # Backward pass
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()

        print(f"Epoch [{epoch + 1}/{epochs}] — Loss: {loss.item():.6f}")

    # Save trained model
    save_path = os.path.join(model_dir, "lstm_model.pth")
    torch.save(model.state_dict(), save_path)
    print(f"\nModel saved to {save_path}")

    return model, input_size


def evaluate(model):
    """Evaluate the trained model on the test set."""
    # Load test data
    X_test = np.load(os.path.join(data_dir, "X_test.npy"))
    y_test = np.load(os.path.join(data_dir, "y_test.npy"))

    # Convert to PyTorch tensors
    X_test_tensor = torch.tensor(X_test, dtype=torch.float32)
    y_test_tensor = torch.tensor(y_test, dtype=torch.float32)

    # Run inference
    model.eval()
    with torch.no_grad():
        predictions = model(X_test_tensor)

    # Compute metrics
    mse = nn.MSELoss()(predictions, y_test_tensor).item()
    mae = nn.L1Loss()(predictions, y_test_tensor).item()

    print("\n--- Evaluation on Test Set ---")
    print(f"MSE: {mse:.6f}")
    print(f"MAE: {mae:.6f}")


if __name__ == "__main__":
    trained_model, _ = train()
    evaluate(trained_model)
