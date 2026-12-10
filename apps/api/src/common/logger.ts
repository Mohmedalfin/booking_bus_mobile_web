import pino from "pino";

// Never log credentials: Firebase ID tokens arrive in the Authorization header.
export const logger = pino({
  redact: [
    "password",
    "token",
    "idToken",
    "authorization",
    "cookie",
    "*.token",
    "*.idToken",
    "*.authorization",
    "req.headers.authorization",
    "req.headers.cookie",
    "headers.authorization",
    "JWT_SECRET",
    "MIDTRANS_SERVER_KEY",
  ],
});
