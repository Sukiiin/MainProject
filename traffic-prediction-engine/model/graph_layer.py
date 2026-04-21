import torch
import torch.nn as nn


class GraphConvLayer(nn.Module):
    """Simple graph convolution layer.

    Computes H = A × X × W, where:
        A: adjacency matrix (nodes × nodes)
        X: node feature matrix (nodes × input_features)
        W: learnable weight matrix (input_features × output_features)

    Args:
        in_features:  Number of input features per node.
        out_features: Number of output features per node.
    """

    def __init__(self, in_features, out_features):
        super(GraphConvLayer, self).__init__()
        self.weight = nn.Linear(in_features, out_features, bias=False)

    def forward(self, X, A):
        """Forward pass.

        Args:
            X: Tensor of shape (nodes, in_features) — node features.
            A: Tensor of shape (nodes, nodes) — adjacency matrix.

        Returns:
            H: Tensor of shape (nodes, out_features) — aggregated features.
        """
        # Aggregate neighbour features: A × X
        AX = torch.matmul(A, X)  # (nodes, in_features)

        # Linear transform
        H = self.weight(AX)  # (nodes, out_features)

        return H
