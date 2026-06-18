# RAPTOR routing API — long-running Python service (NOT for Vercel serverless).
# Build context: Raptor/  (parent of deploy/)
#   docker build -f deploy/Dockerfile -t raptor-api .

FROM python:3.12-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ .
COPY gtfs_data/ /app/gtfs_data

ENV RAPTOR_DATA_DIR=/app/gtfs_data \
    RAPTOR_HOST=0.0.0.0 \
    RAPTOR_PORT=8080 \
    RAPTOR_RELOAD=false \
    OSRM_DRIVING_URL=https://osrm-driving.az3tech.com \
    OSRM_WALKING_URL=https://osrm-walking.az3tech.com \
    OSRM_TIMEOUT_SEC=30 \
    RAPTOR_CORS_ORIGINS=* \
    RAPTOR_LEAVE_NOW=false \
    RAPTOR_DEFAULT_DEPARTURE=17:00:00

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=10s --start-period=120s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/health', timeout=5)"

CMD ["python", "server.py"]
