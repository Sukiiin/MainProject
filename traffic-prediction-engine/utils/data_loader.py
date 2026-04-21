import os
import pandas as pd

def load_dataset(path):
    required_columns = [
        "timestamp",
        "distanceMeters",
        "durationSeconds",
        "trafficDelaySeconds",
        "noTrafficDurationSeconds",
        "congestionRatio"
    ]
    
    if not os.path.exists(path):
        # Create fallback file as requested
        base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        create_path = os.path.join(base_dir, "data", "traffic_dataset.csv")
        
        # Ensure the directory exists
        os.makedirs(os.path.dirname(create_path), exist_ok=True)
        
        # Write headers
        df = pd.DataFrame(columns=required_columns)
        df.to_csv(create_path, index=False)
        return df
        
    # Read the existing dataset
    df = pd.read_csv(path)
    
    # Validate required columns
    missing_cols = [col for col in required_columns if col not in df.columns]
    if missing_cols:
        raise ValueError(f"Missing required columns: {missing_cols}")
        
    return df
