FROM python:3.10-slim

WORKDIR /proxy
RUN pip install --no-cache-dir "httpx>=0.27.0,<0.29.0"
COPY proxy.py /proxy/proxy.py
RUN useradd -m -s /bin/bash proxyuser
USER proxyuser

EXPOSE 8888
CMD ["python", "/proxy/proxy.py"]
