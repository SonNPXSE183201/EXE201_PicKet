FROM python:3.12-slim
WORKDIR /app
# pg_dump must be at least the Supabase server version (PostgreSQL 17); age encrypts the dumps.
RUN apt-get update \
    && apt-get install -y --no-install-recommends postgresql-client-17 age \
    && rm -rf /var/lib/apt/lists/*
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
    && useradd --system --uid 10001 worker \
    && mkdir /state /scratch /landing && chown worker /state /scratch
COPY ai_budget_alerts.py apk_verify.py billing_budget.py db_backup.py landing_publish.py metrics.py r2_store.py telegram_alerts.py worker.py ./
USER worker
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
CMD ["python", "worker.py"]
