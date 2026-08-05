FROM node:24-alpine
COPY package.json package-lock.json /app/
WORKDIR /app
RUN npm ci --omit=dev
COPY public /app/public
RUN addgroup -S app && adduser -S app -G app
USER app
EXPOSE 8080
CMD ["npm", "run", "start"]
