import os
import sys
import numpy as np
import pandas as pd
from sklearn.preprocessing import MinMaxScaler
import joblib

# Add the project root to the python path to import utils
base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if base_dir not in sys.path:
    sys.path.append(base_dir)

from utils.data_loader import load_dataset

def preprocess_data(input_path):
    df = load_dataset(input_path)
    
    if not df.empty:
        # Sort by timestamp
        df['timestamp'] = pd.to_datetime(df['timestamp'])
        df = df.sort_values(by='timestamp')
        
        # Drop rows with missing values
        df = df.dropna()
        
        # Normalize columns using MinMax scaling
        if not df.empty:
            scaler = MinMaxScaler()
            cols_to_scale = ['trafficDelaySeconds', 'durationSeconds']
            df[cols_to_scale] = scaler.fit_transform(df[cols_to_scale])

            # Persist scaler for future inference
            scaler_path = os.path.join(base_dir, "data", "scaler.pkl")
            os.makedirs(os.path.dirname(scaler_path), exist_ok=True)
            joblib.dump(scaler, scaler_path)
            print(f"Scaler saved to {scaler_path}")
            
    # Save processed data
    output_path = os.path.join(base_dir, "data", "processed.csv")
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    df.to_csv(output_path, index=False)
    print(f"Processed data saved to {output_path}")
    return df

WINDOW_SIZE = 5

def create_sequences(df):
    """Convert processed dataframe into time-series sequences.

    For each timestep:
        Input  = previous WINDOW_SIZE rows (all feature columns)
        Output = next row's trafficDelaySeconds

    Returns:
        X : np.ndarray of shape (samples, WINDOW_SIZE, features)
        y : np.ndarray of shape (samples, 1)
    """
    # Use numeric columns as features
    feature_cols = df.select_dtypes(include=[np.number]).columns.tolist()
    data = df[feature_cols].values

    target_idx = feature_cols.index("trafficDelaySeconds")

    X, y = [], []
    for i in range(len(data) - WINDOW_SIZE):
        X.append(data[i : i + WINDOW_SIZE])
        y.append(data[i + WINDOW_SIZE, target_idx])

    X = np.array(X)                # (samples, WINDOW_SIZE, features)
    y = np.array(y).reshape(-1, 1) # (samples, 1)

    # Save arrays
    data_dir = os.path.join(base_dir, "data")
    os.makedirs(data_dir, exist_ok=True)
    np.save(os.path.join(data_dir, "X.npy"), X)
    np.save(os.path.join(data_dir, "y.npy"), y)
    print(f"Saved X{X.shape} and y{y.shape} to {data_dir}")

    return X, y

TRAIN_RATIO = 0.8

def split_train_test(X, y):
    """Split sequences into train/test sets preserving temporal order.

    80% train, 20% test — no shuffling.

    Saves:
        X_train.npy, X_test.npy, y_train.npy, y_test.npy
    """
    split_idx = int(len(X) * TRAIN_RATIO)

    X_train, X_test = X[:split_idx], X[split_idx:]
    y_train, y_test = y[:split_idx], y[split_idx:]

    data_dir = os.path.join(base_dir, "data")
    os.makedirs(data_dir, exist_ok=True)
    np.save(os.path.join(data_dir, "X_train.npy"), X_train)
    np.save(os.path.join(data_dir, "X_test.npy"), X_test)
    np.save(os.path.join(data_dir, "y_train.npy"), y_train)
    np.save(os.path.join(data_dir, "y_test.npy"), y_test)
    print(f"Train split: X_train{X_train.shape}, y_train{y_train.shape}")
    print(f"Test  split: X_test{X_test.shape}, y_test{y_test.shape}")

    return X_train, X_test, y_train, y_test

if __name__ == "__main__":
    input_file = os.path.join(base_dir, "data", "traffic_dataset.csv")
    processed_df = preprocess_data(input_file)
    if not processed_df.empty and len(processed_df) > WINDOW_SIZE:
        X, y = create_sequences(processed_df)
        split_train_test(X, y)
    else:
        print("Not enough data to create sequences.")
