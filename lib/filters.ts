import { parseAmount } from "./domain/money";
import type { OperationFilters } from "./ledger/queries";
import { resolvePeriod } from "./period";

export function parseOperationFilters(sp: Record<string, string | undefined>) {
  const period = resolvePeriod(sp, "month");
  const f: OperationFilters = {
    q: sp.q || undefined,
    type: sp.type || undefined,
    scope: sp.scope || undefined,
    serviceId: sp.service || undefined,
    personId: sp.person || undefined,
    status: sp.status || undefined,
    from: period.from,
    to: period.to,
    minAmount: parseAmount(sp.min ?? "") ?? undefined,
    maxAmount: parseAmount(sp.max ?? "") ?? undefined,
  };
  return { filters: f, period };
}
