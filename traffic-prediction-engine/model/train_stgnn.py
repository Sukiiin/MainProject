import os
import sys
import numpy as np
import torch
import torch.nn as nn

# Project paths
base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
data_dir = os.path.join(base_dir, "data")
model_dir = os.path.dirname(os.path.abspath(__file__))

if base_dir not in sys.path:
    sys.path.append(base_dir)

from stgnn_model import STGNNModel
from utils.graph_builder import build_adjacency_matrix


def train_stgnn():
    # Load training data
    X_train = np.load(os.path.join(data_dir, "X_train.npy"))
    y_train = np.load(os.path.join(data_dir, "y_train.npy"))

    print(f"X_train shape: {X_train.shape}")
    print(f"y_train shape: {y_train.shape}")

    # Build adjacency matrix from training samples
    A = build_adjacency_matrix(X_train)
    print(f"Adjacency matrix shape: {A.shape}")
    print(f"Total edges: {int(A.sum())}")

    # Convert to PyTorch tensors
    X_train_tensor = torch.tensor(X_train, dtype=torch.float32)
    y_train_tensor = torch.tensor(y_train, dtype=torch.float32)
    A_tensor = torch.tensor(A, dtype=torch.float32)

    # Initialize model
    input_size = X_train.shape[2]  # number of features
    model = STGNNModel(input_size=input_size, hidden_size=64)

    # Loss function and optimizer
    criterion = nn.MSELoss()
    optimizer = torch.optim.Adam(model.parameters(), lr=0.001)

    # Training loop
    epochs = 20
    for epoch in range(epochs):
        model.train()

        # Forward pass
        output = model(X_train_tensor, A_tensor)
        loss = criterion(output, y_train_tensor)

        # Backward pass
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()

        print(f"Epoch [{epoch + 1}/{epochs}] — Loss: {loss.item():.6f}")

    # Save trained model
    save_path = os.path.join(model_dir, "stgnn_model.pth")
    torch.save(model.state_dict(), save_path)
    print(f"\nST-GNN model saved to {save_path}")

    return model, A_tensor


def evaluate_stgnn(model, A_tensor):
    """Evaluate the trained ST-GNN on the test set."""
    X_test = np.load(os.path.join(data_dir, "X_test.npy"))
    y_test = np.load(os.path.join(data_dir, "y_test.npy"))

    X_test_tensor = torch.tensor(X_test, dtype=torch.float32)
    y_test_tensor = torch.tensor(y_test, dtype=torch.float32)

    # Build adjacency for test samples
    A_test = build_adjacency_matrix(X_test)
    A_test_tensor = torch.tensor(A_test, dtype=torch.float32)

    model.eval()
    with torch.no_grad():
        predictions = model(X_test_tensor, A_test_tensor)

    mse = nn.MSELoss()(predictions, y_test_tensor).item()
    mae = nn.L1Loss()(predictions, y_test_tensor).item()

    print("\n--- ST-GNN Evaluation on Test Set ---")
    print(f"MSE: {mse:.6f}")
    print(f"MAE: {mae:.6f}")


if __name__ == "__main__":
    trained_model, A = train_stgnn()
    evaluate_stgnn(trained_model, A)
