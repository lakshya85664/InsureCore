FROM python:3.13-slim
LABEL org.opencontainers.image.source="https://github.com/lakshya85664/InsureCore"
WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && pip check
COPY *.py ./
USER 10001
CMD ["uvicorn","main:app","--host","0.0.0.0","--port","8000"]
