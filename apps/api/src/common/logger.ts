import pino from "pino";
export const logger = pino({
  redact: [
    "password",
    "token",
    "authorization",
    "cookie",
    "DATABASE_URL",
    "JWT_SECRET",
    "MIDTRANS_SERVER_KEY",
  ],
});
