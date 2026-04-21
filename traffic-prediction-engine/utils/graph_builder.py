import numpy as np
from sklearn.metrics.pairwise import cosine_similarity


def build_adjacency_matrix(X, threshold=0.8):
    """Build a binary adjacency matrix from sample similarity.

    Steps:
        1. Flatten each sample (timesteps × features) into a 1D vector.
        2. Compute pairwise cosine similarity across all samples.
        3. Threshold: similarity > threshold → 1, else → 0.
        4. Zero out the diagonal (no self-loops).

    Args:
        X:         numpy array of shape (samples, timesteps, features).
        threshold: Cosine similarity cutoff for creating an edge (default 0.8).

    Returns:
        A: numpy array of shape (samples, samples) — binary adjacency matrix.
    """
    num_samples = X.shape[0]

    # Flatten each sample into a 1D vector
    X_flat = X.reshape(num_samples, -1)  # (samples, timesteps * features)

    # Compute cosine similarity matrix
    sim_matrix = cosine_similarity(X_flat)  # (samples, samples)

    # Apply threshold to create binary adjacency
    A = (sim_matrix > threshold).astype(np.float32)

    # Remove self-loops
    np.fill_diagonal(A, 0)

    return A


if __name__ == "__main__":
    import os

    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    x_path = os.path.join(base_dir, "data", "X.npy")

    if os.path.exists(x_path):
        X = np.load(x_path)
        print(f"Loaded X with shape: {X.shape}")

        A = build_adjacency_matrix(X)
        print(f"Adjacency matrix shape: {A.shape}")
        print(f"Total edges: {int(A.sum())}")
        print(f"Density: {A.sum() / (A.shape[0] * (A.shape[0] - 1)):.4f}")
    else:
        print("X.npy not found. Run preprocess.py first.")
