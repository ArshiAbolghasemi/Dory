FROM node:20-bookworm-slim

WORKDIR /workspace

COPY package*.json ./
RUN npm install

COPY . .

CMD ["npm", "run", "build"]
