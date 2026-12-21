FROM python:3.12-slim

# mysqlclient needs the MySQL client headers and a compiler to build
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
       build-essential pkg-config default-libmysqlclient-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

ENV PYTHONUNBUFFERED=1
ENV PORT=8000
EXPOSE 8000

# Hosting platforms set $PORT; default to 8000 otherwise
CMD gunicorn --bind 0.0.0.0:${PORT} --workers 2 --timeout 60 app:app
