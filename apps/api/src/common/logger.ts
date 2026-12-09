import pino from "pino";
export const logger = pino({
  redact: [
    "password",
    "token",
    "authorization",
    "cookie",
    "JWT_SECRET",
    "MIDTRANS_SERVER_KEY",
  ],
});
