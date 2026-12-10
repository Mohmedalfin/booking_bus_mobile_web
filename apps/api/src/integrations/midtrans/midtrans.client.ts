import { formatMidtransTime } from "./midtrans.status.js";
import {
  GatewayRejectedError,
  GatewayUnavailableError,
  type MidtransTransaction,
  type PaymentGateway,
  type SnapRequest,
  type SnapResult,
} from "./midtrans.types.js";

const SANDBOX = {
  snap: "https://app.sandbox.midtrans.com/snap/v1/transactions",
  status: (orderId: string) =>
    `https://api.sandbox.midtrans.com/v2/${encodeURIComponent(orderId)}/status`,
};
const TIMEOUT_MS = 10_000;

/**
 * Midtrans sandbox over HTTPS (Basic auth with the Server Key). Never called inside a
 * Firestore transaction; the key and Snap token are never logged.
 */
export function createMidtransGateway(config: {
  serverKey: string;
}): PaymentGateway {
  const authorization = `Basic ${Buffer.from(`${config.serverKey}:`).toString("base64")}`;

  async function call(url: string, init: RequestInit) {
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          authorization,
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new GatewayUnavailableError("Midtrans tidak dapat dihubungi");
    }
    const body = (await response.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    return { status: response.status, body };
  }

  return {
    environment: "sandbox",

    async createSnapTransaction(request: SnapRequest): Promise<SnapResult> {
      const { status, body } = await call(SANDBOX.snap, {
        method: "POST",
        body: JSON.stringify({
          transaction_details: {
            order_id: request.orderId,
            gross_amount: request.grossAmount,
          },
          item_details: [
            {
              id: request.itemId,
              name: request.itemName.slice(0, 50),
              price: request.grossAmount,
              quantity: 1,
            },
          ],
          customer_details: {
            first_name: request.customer.name.slice(0, 50),
            email: request.customer.email,
            phone: request.customer.phone,
          },
          ...(request.expiry
            ? {
                expiry: {
                  start_time: formatMidtransTime(request.expiry.start),
                  unit: "minute",
                  duration: request.expiry.durationMinutes,
                },
              }
            : {}),
          ...(request.finishUrl
            ? { callbacks: { finish: request.finishUrl } }
            : {}),
        }),
      });
      if (status >= 500)
        throw new GatewayUnavailableError(`Midtrans Snap ${status}`);
      if (
        status >= 400 ||
        typeof body.token !== "string" ||
        typeof body.redirect_url !== "string"
      ) {
        throw new GatewayRejectedError(
          `Midtrans Snap menolak transaksi (${status})`,
          status,
        );
      }
      return { token: body.token, redirectUrl: body.redirect_url };
    },

    async getStatus(orderId: string): Promise<MidtransTransaction | null> {
      const { status, body } = await call(SANDBOX.status(orderId), {
        method: "GET",
      });
      if (status >= 500)
        throw new GatewayUnavailableError(`Midtrans status ${status}`);
      // The status API reports "not found" in the body's status_code with HTTP 200 or 404.
      if (status === 404 || body.status_code === "404") return null;
      if (status >= 400 || typeof body.transaction_status !== "string") {
        throw new GatewayUnavailableError(
          `Midtrans status tidak dikenali (${status})`,
        );
      }
      return body as unknown as MidtransTransaction;
    },
  };
}
