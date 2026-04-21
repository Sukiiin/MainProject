export async function getPredictedTraffic(sequence: number[][]): Promise<number | null> {
  try {
    const response = await fetch("http://localhost:8000/predict", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sequence }),
    });

    if (!response.ok) {
      return null;
    }

    const data = await response.json();
    return data.predictedTraffic;
  } catch {
    return null;
  }
}
