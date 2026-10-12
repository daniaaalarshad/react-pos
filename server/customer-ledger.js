import { ApiError, text } from "./validation.js";

export function entryInput(body) {
  if (
    typeof body.id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      body.id,
    )
  )
    throw new ApiError(400, "Invalid entry reference.");
  if (!["sale", "payment"].includes(body.type))
    throw new ApiError(400, "Select sale or payment.");
  const amount = body.amount;
  if (
    typeof amount !== "number" ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    amount > 999999 ||
    Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001
  )
    throw new ApiError(
      400,
      "Enter an amount between 0.01 and 999999 with at most two decimal places.",
    );
  let date = null;
  if (body.date !== undefined) {
    if (
      typeof body.date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(
        body.date,
      ) ||
      !Number.isFinite(Date.parse(body.date))
    )
      throw new ApiError(400, "Enter a valid date and time.");
    date = new Date(body.date).toISOString();
  }
  return {
    id: body.id,
    type: body.type,
    amount_paisa: Math.round(amount * 100),
    description: text(
      body.description,
      "description",
      body.type === "sale" ? Infinity : 300,
      body.type === "payment",
    ),
    date,
  };
}

export function ledgerTotals(entries) {
  const totals = entries.reduce(
    (result, entry) => {
      result[entry.type === "sale" ? "sales" : "payments"] +=
        entry.amount_paisa;
      return result;
    },
    { sales: 0, payments: 0 },
  );
  return {
    sales: totals.sales / 100,
    payments: totals.payments / 100,
    balance: (totals.sales - totals.payments) / 100,
  };
}
