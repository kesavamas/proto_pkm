# SIGAP forecast API. Build from the repository root:
#   docker build -t sigap-api .
#   docker run -p 8000:8000 -e ALLOWED_ORIGINS=http://localhost:5173 sigap-api
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PORT=8000

# libgomp1 is required by the XGBoost wheel.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Runtime needs: code, dumped weights, climate/ONI cache, and the two
# public/data files the forecast engine reads at startup.
COPY scripts/ml ./scripts/ml
COPY models ./models
COPY scripts/.cache/ml_climate.json scripts/.cache/oni.json ./scripts/.cache/
COPY public/data/zones.geojson public/data/ml-metrics.json ./public/data/

RUN useradd --create-home --uid 10001 app \
    && chown -R app:app /app
USER app

EXPOSE 8000
CMD ["sh", "-c", "python scripts/ml/forecast.py --serve ${PORT:-8000} --host 0.0.0.0"]
