/** Subset of Midtrans transaction status fields the backend relies on. */
export interface MidtransTransaction {
  order_id: string;
  transaction_id?: string;
  transaction_status: string;
  fraud_status?: string;
  status_code: string;
  gross_amount: string;
  currency?: string;
  payment_type?: string;
  merchant_id?: string;
  transaction_time?: string;
  settlement_time?: string;
  signature_key?: string;
}

export interface SnapRequest {
  orderId: string;
  grossAmount: number;
  itemName: string;
  itemId: string;
  customer: { name: string; email: string; phone: string };
  /** Snap expiry must not outlive the invoice deadline (BR-PAY-02, D7). */
  expiry: { start: Date; durationMinutes: number } | null;
  finishUrl: string | null;
}

export interface SnapResult {
  token: string;
  redirectUrl: string;
}

/** Thrown when Midtrans could not be reached or answered 5xx: outcome is UNKNOWN. */
export class GatewayUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GatewayUnavailableError";
  }
}

/** Midtrans rejected the request (4xx), e.g. duplicate order_id. */
export class GatewayRejectedError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
    this.name = "GatewayRejectedError";
  }
}

export interface PaymentGateway {
  readonly environment: "sandbox";
  createSnapTransaction(request: SnapRequest): Promise<SnapResult>;
  /** null when Midtrans has no transaction for the order yet (customer never paid). */
  getStatus(orderId: string): Promise<MidtransTransaction | null>;
}
