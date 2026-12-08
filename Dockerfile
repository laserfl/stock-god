FROM node:20-alpine

WORKDIR /opt/application

# 服务端只有一个第三方依赖（对象存储 SDK），构建时装上。
COPY server ./server
RUN cd server && npm install --omit=dev --no-audit --no-fund
# 运行时数据（关卡库 / 账号库 / 行情）不进镜像，全部从对象存储拉到 /data。
# 镜像里只保留一份首次部署用的关卡种子。
RUN rm -rf ./server/data
COPY server/data/levels.json ./seed/levels.json
COPY run.sh ./run.sh

RUN chmod +x ./run.sh \
    && mkdir -p /data/market

ENV NODE_ENV=production \
    PORT=8000 \
    HOST=0.0.0.0 \
    DATA_DIR=/data \
    LEVELS_FILE=/data/levels.json \
    LEVELS_SEED_VERSION=7 \
    SERVICE_MODE=all

EXPOSE 8000

CMD ["./run.sh"]
