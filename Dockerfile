FROM node:20-alpine

WORKDIR /opt/application

# 服务端零第三方依赖，直接复制源码即可。
COPY server ./server
COPY server/data/levels.json ./seed/levels.json
COPY run.sh ./run.sh

RUN chmod +x ./run.sh \
    && mkdir -p /data/market

ENV NODE_ENV=production \
    PORT=8000 \
    HOST=0.0.0.0 \
    DATA_DIR=/data \
    LEVELS_FILE=/data/levels.json \
    LEVELS_SEED_VERSION=5 \
    SERVICE_MODE=all

EXPOSE 8000

CMD ["./run.sh"]
