FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
    && useradd --system --uid 10001 worker \
    && mkdir /state /scratch /landing && chown worker /state /scratch
COPY apk_verify.py landing_publish.py metrics.py r2_store.py worker.py ./
USER worker
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
CMD ["python", "worker.py"]
