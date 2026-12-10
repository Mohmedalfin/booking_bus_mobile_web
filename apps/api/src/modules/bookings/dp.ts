import { AppError } from "../../common/errors.js";
import { assertIdr } from "../../common/money.js";
import type { PolicyVersionDoc } from "../../db/schemas/index.js";

/**
 * DP from the active policy (DEC-06 values). PERCENT is rounded DOWN to the policy's
 * rounding unit so the customer is never asked for more than the stated percentage.
 * A policy that cannot yield 0 < DP < total for this booking is a configuration gap,
 * not something to patch with a default (BR-PRC-07).
 */
export function calculateDp(total: number, rule: PolicyVersionDoc["dpRule"]) {
  assertIdr(total);
  const dpAmount =
    rule.type === "FIXED"
      ? rule.amount
      : Math.floor((total * rule.percent) / 100 / rule.roundingUnit) *
        rule.roundingUnit;
  if (!(dpAmount > 0 && dpAmount < total)) {
    throw new AppError(
      "POLICY_NOT_CONFIGURED",
      "Aturan DP tidak menghasilkan nominal DP yang sah untuk total ini",
      {
        total: String(total),
      },
    );
  }
  return { dpAmount, balanceAmount: total - dpAmount };
}
