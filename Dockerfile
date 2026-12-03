FROM node:20-alpine

WORKDIR /app

# 服务端零第三方依赖，直接复制源码即可。
COPY server ./server
COPY docker/entrypoint.sh /usr/local/bin/stock-god-entrypoint
COPY server/data/levels.json ./seed/levels.json

RUN chmod +x /usr/local/bin/stock-god-entrypoint \
    && mkdir -p /data/market

ENV NODE_ENV=production \
    PORT=8080 \
    HOST=0.0.0.0 \
    DATA_DIR=/data \
    LEVELS_FILE=/data/levels.json \
    SERVICE_MODE=all

EXPOSE 8080

ENTRYPOINT ["stock-god-entrypoint"]
CMD ["node", "server/server.js"]
