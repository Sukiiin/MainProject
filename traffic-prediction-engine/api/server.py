import os
import sys
from typing import List, Optional
from contextlib import asynccontextmanager

import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

# Add project root to path
base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if base_dir not in sys.path:
    sys.path.append(base_dir)

from utils.model_loader import load_model, load_scaler
from model.predict import predict, validate_sequence, EXPECTED_TIMESTEPS

# Paths
MODEL_PATH = os.path.join(base_dir, "model", "lstm_model.pth")
SCALER_PATH = os.path.join(base_dir, "data", "scaler.pkl")
X_TRAIN_PATH = os.path.join(base_dir, "data", "X_train.npy")

# Global references — loaded once at startup
_model = None
_scaler = None
_input_size = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Load model and scaler once at startup."""
    global _model, _scaler, _input_size

    # Determine input_size from training data
    X_train = np.load(X_TRAIN_PATH)
    _input_size = X_train.shape[2]

    _scaler = load_scaler(SCALER_PATH)
    _model = load_model(MODEL_PATH, input_size=_input_size)

    print(f"Model loaded  — input_size={_input_size}")
    print(f"Scaler loaded — {SCALER_PATH}")

    yield  # app runs

    # Cleanup (nothing to release)
    print("Shutting down prediction server.")


app = FastAPI(
    title="Traffic Prediction Engine",
    description="LSTM-based traffic delay prediction API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------- Request / Response schemas ----------

class PredictRequest(BaseModel):
    sequence: List[List[float]]


class PredictResponse(BaseModel):
    predictedTraffic: Optional[float] = None


# ---------- Endpoints ----------

@app.get("/health")
async def health():
    return {"status": "ok"}


@app.post("/predict", response_model=PredictResponse)
async def predict_endpoint(request: PredictRequest):
    """Predict the next trafficDelaySeconds from a sequence of recent observations."""
    try:
        sequence = np.array(request.sequence, dtype=np.float32)

        # Validate shape and values
        validate_sequence(sequence, expected_features=_input_size)

        # Run prediction (model & scaler already loaded)
        result = predict(
            sequence,
            model=_model,
            scaler=_scaler,
            input_size=_input_size,
        )

        return PredictResponse(predictedTraffic=round(result, 4))

    except Exception as e:
        print(f"Prediction error: {e}")
        return PredictResponse(predictedTraffic=None)


# ---------- Run with: uvicorn api.server:app ----------

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("api.server:app", host="0.0.0.0", port=8000, reload=False)
