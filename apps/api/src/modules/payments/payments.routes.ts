import { Router, type Response } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { sendData } from "../../common/http.js";
import { getAuthContext } from "../auth/auth.middleware.js";
import {
  instructionsInputSchema,
  paymentListQuerySchema,
  rejectSchema,
  toInstructionsDto,
  toPaymentDto,
  uploadFieldsSchema,
} from "./payments.schemas.js";
import {
  createPaymentsService,
  type PaymentPrincipal,
  type PaymentsConfig,
} from "./payments.service.js";
import { readUpload } from "./upload.js";

const sendProof = (
  res: Response,
  proof: { bytes: Buffer; contentType: string },
) => {
  res
    .status(200)
    .set({
      "Content-Type": proof.contentType,
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    })
    .send(proof.bytes);
};

export function createPaymentsRouters(deps: {
  firestore: Firestore;
  now: () => Date;
  config: PaymentsConfig;
}) {
  const service = createPaymentsService(deps.firestore, deps.now, deps.config);
  const principal = (res: Response): PaymentPrincipal => {
    const context = getAuthContext(res);
    return {
      uid: context.uid,
      role: context.profile.role,
      correlationId: res.locals.requestId as string,
    };
  };

  // Di belakang rantai CUSTOMER.
  const customerRouter = Router();
  customerRouter.get("/payment-instructions", async (_req, res) => {
    sendData(res, toInstructionsDto(await service.getInstructions()));
  });
  customerRouter.post("/bookings/:id/payments", async (req, res) => {
    const parsed = await readUpload(req);
    const fields = uploadFieldsSchema.parse(parsed.fields);
    const created = await service.upload(
      String(req.params.id),
      principal(res),
      {
        ...fields,
        bytes: parsed.bytes,
        declaredType: parsed.declaredType,
      },
    );
    sendData(res, toPaymentDto(created.id, created.doc), 201);
  });
  customerRouter.get("/bookings/:id/payments", async (req, res) => {
    const rows = await service.listForBooking(
      String(req.params.id),
      principal(res),
    );
    sendData(
      res,
      rows.map((r) => toPaymentDto(r.id, r.doc)),
    );
  });
  customerRouter.get("/payments/:id/proof", async (req, res) => {
    sendProof(
      res,
      await service.readProof(String(req.params.id), principal(res)),
    );
  });

  // Di belakang rantai ADMIN.
  const adminRouter = Router();
  adminRouter.get("/payment-instructions", async (_req, res) => {
    sendData(res, toInstructionsDto(await service.getInstructions()));
  });
  adminRouter.put("/payment-instructions", async (req, res) => {
    const saved = await service.saveInstructions(
      instructionsInputSchema.parse(req.body),
      {
        uid: principal(res).uid,
        correlationId: res.locals.requestId as string,
      },
    );
    sendData(res, toInstructionsDto(saved));
  });
  adminRouter.get("/payments", async (req, res) => {
    const query = paymentListQuerySchema.parse(req.query);
    const { rows, nextCursor } = await service.listForAdmin(
      { status: query.status },
      { limit: query.limit, cursor: query.cursor },
    );
    sendData(
      res,
      rows.map((r) =>
        toPaymentDto(r.id, r.doc, {
          kodeBooking: r.kodeBooking,
          namaCustomer: r.namaCustomer,
        }),
      ),
      200,
      { nextCursor },
    );
  });
  adminRouter.get("/payments/:id", async (req, res) => {
    const found = await service.get(String(req.params.id), principal(res));
    sendData(res, toPaymentDto(found.id, found.doc));
  });
  adminRouter.get("/payments/:id/proof", async (req, res) => {
    sendProof(
      res,
      await service.readProof(String(req.params.id), principal(res)),
    );
  });
  adminRouter.get("/bookings/:id/payments", async (req, res) => {
    const rows = await service.listForBooking(
      String(req.params.id),
      principal(res),
    );
    sendData(
      res,
      rows.map((r) => toPaymentDto(r.id, r.doc)),
    );
  });
  adminRouter.post("/payments/:id/approve", async (req, res) => {
    const result = await service.approve(String(req.params.id), principal(res));
    sendData(res, {
      ...toPaymentDto(result.id, result.doc),
      statusBooking: result.bookingStatus,
    });
  });
  adminRouter.post("/payments/:id/reject", async (req, res) => {
    const body = rejectSchema.parse(req.body ?? {});
    const result = await service.reject(
      String(req.params.id),
      principal(res),
      body.catatan,
    );
    sendData(res, toPaymentDto(result.id, result.doc));
  });

  return { customerRouter, adminRouter };
}
