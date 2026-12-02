# DATA HANDLE backend — production image (v2.0.0).
# python:3.12-slim, uvicorn on $PORT (Render/Cloud Run set PORT; default 8000).
# NOTE on size: pandas + numpy + scipy + scikit-learn make this image large
# (~1.5-2 GB). That is why Vercel Python Functions (250 MB limit) cannot host
# the full engine — see docs/BACKEND_DEPLOYMENT.md.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DATA_HANDLE_HOST=0.0.0.0 \
    DATA_HANDLE_DATA_DIR=/data

WORKDIR /app

# Build deps for numpy/scipy wheels are prebuilt; only runtime libs needed.
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ ./backend/
COPY data/samples/ ./data/samples/

# Writable data dir for datasets/models/reports/jobs DB.
RUN mkdir -p /data && chmod 777 /data

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import os,urllib.request; urllib.request.urlopen('http://127.0.0.1:'+os.environ.get('PORT','8000')+'/ready')" || exit 1

CMD ["sh", "-c", "python backend/run.py"]
