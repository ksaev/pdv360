import { test } from "node:test";
import assert from "node:assert/strict";
import { computeMovements, BusinessError } from "../lib/domain/operations";
import { computeTariff, type TariffRule } from "../lib/domain/tariffs";
import { formatAmount, parseAmount } from "../lib/domain/money";

test("dépôt : espèces + (montant + frais), float − montant, revenu = frais + commission", () => {
  const r = computeMovements({
    type: "deposit",
    amount: 50000,
    fee: 0,
    commission: 250,
    commissionCredited: false,
    cashWalletId: "cash",
    floatWalletId: "om",
  });
  assert.deepEqual(
    r.movements.map((m) => [m.walletId, m.amount]),
    [
      ["cash", 50000],
      ["om", -50000],
    ],
  );
  assert.equal(r.cashAmount, 50000);
  assert.equal(r.revenue, 250);
});

test("dépôt avec frais client et commission créditée immédiatement", () => {
  const r = computeMovements({
    type: "deposit",
    amount: 10000,
    fee: 100,
    commission: 50,
    commissionCredited: true,
    cashWalletId: "cash",
    floatWalletId: "wave",
  });
  assert.deepEqual(
    r.movements.map((m) => [m.walletId, m.amount]),
    [
      ["cash", 10100],
      ["wave", -10000],
      ["wave", 50],
    ],
  );
  assert.equal(r.cashAmount, 10100);
  assert.equal(r.revenue, 150);
});

test("retrait : float + montant, espèces − (montant − frais)", () => {
  const r = computeMovements({
    type: "withdrawal",
    amount: 20000,
    fee: 200,
    commission: 100,
    commissionCredited: false,
    cashWalletId: "cash",
    floatWalletId: "mtn",
  });
  assert.deepEqual(
    r.movements.map((m) => [m.walletId, m.amount]),
    [
      ["mtn", 20000],
      ["cash", -19800],
    ],
  );
  assert.equal(r.cashAmount, 19800);
  assert.equal(r.revenue, 300);
});

test("le montant transactionnel n'est jamais un revenu", () => {
  for (const type of ["deposit", "withdrawal"] as const) {
    const r = computeMovements({
      type,
      amount: 1_000_000,
      fee: 0,
      commission: 0,
      commissionCredited: false,
      cashWalletId: "c",
      floatWalletId: "f",
    });
    assert.equal(r.revenue, 0);
  }
});

test("refus : frais ≥ montant de retrait, montant nul, mêmes portefeuilles", () => {
  assert.throws(
    () =>
      computeMovements({
        type: "withdrawal",
        amount: 100,
        fee: 100,
        commission: 0,
        commissionCredited: false,
        cashWalletId: "c",
        floatWalletId: "f",
      }),
    BusinessError,
  );
  assert.throws(() => computeMovements({ type: "received", amount: 0, walletId: "p" }), BusinessError);
  assert.throws(() => computeMovements({ type: "received", amount: 10.5, walletId: "p" }), BusinessError);
  assert.throws(
    () => computeMovements({ type: "transfer", amount: 10, fromWalletId: "a", toWalletId: "a" }),
    BusinessError,
  );
});

test("remboursement : sens selon l'engagement", () => {
  assert.equal(computeMovements({ type: "repayment", amount: 5000, walletId: "p", direction: "receivable" }).movements[0].amount, 5000);
  assert.equal(computeMovements({ type: "repayment", amount: 5000, walletId: "p", direction: "payable" }).movements[0].amount, -5000);
});

test("grille tarifaire par tranches (fixe et pourcentage)", () => {
  const rules: TariffRule[] = [
    { id: "1", service_id: "om", operation: "deposit", kind: "commission", min_amount: 0, max_amount: 5000, mode: "fixed", value: 25 },
    { id: "2", service_id: "om", operation: "deposit", kind: "commission", min_amount: 5001, max_amount: null, mode: "percent", value: 50 },
    { id: "3", service_id: "om", operation: "withdrawal", kind: "fee", min_amount: 0, max_amount: null, mode: "percent", value: 100 },
  ];
  assert.equal(computeTariff(rules, "om", "deposit", 5000).commission, 25);
  assert.equal(computeTariff(rules, "om", "deposit", 5001).commission, 25); // 0,5 % de 5001 = 25,005 → 25
  assert.equal(computeTariff(rules, "om", "deposit", 100000).commission, 500);
  assert.equal(computeTariff(rules, "om", "deposit", 100000).fee, 0);
  assert.equal(computeTariff(rules, "om", "withdrawal", 15000).fee, 150);
  assert.equal(computeTariff(rules, "wave", "deposit", 15000).commission, 0);
});

test("saisie et affichage des montants", () => {
  assert.equal(parseAmount("10 000"), 10000);
  assert.equal(parseAmount("1.250.000"), 1250000);
  assert.equal(parseAmount("5000 F"), 5000);
  assert.equal(parseAmount("12,5"), null);
  assert.equal(parseAmount(""), null);
  assert.equal(formatAmount(1250000), "1 250 000 F");
  assert.equal(formatAmount(-500), "-500 F");
});
