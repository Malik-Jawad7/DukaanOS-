import { calcSaleTotals } from '../context/AppContext';

function startOfDay(date) {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

export function buildActivitySeries(sales, purchases, expenses, rangeKey, customRange, products = []) {
  const end = startOfDay(new Date());
  let start = new Date(end);
  if (rangeKey === '7D') start.setDate(end.getDate() - 6);
  else if (rangeKey === '30D') start.setDate(end.getDate() - 29);
  else if (rangeKey === '90D') start.setDate(end.getDate() - 89);
  else if (rangeKey === 'YTD') start = new Date(end.getFullYear(), 0, 1);
  else if (rangeKey === 'CUSTOM' && customRange?.from) start = startOfDay(new Date(customRange.from));
  else start.setDate(end.getDate() - 29);

  const endLimit = rangeKey === 'CUSTOM' && customRange?.to ? startOfDay(new Date(customRange.to)) : end;
  const span = Math.max(1, Math.round((endLimit - start) / 86400000) + 1);
  const bucketCount = span <= 14 ? span : span <= 40 ? 4 : 12;
  const bucketMs = Math.max(86400000, (endLimit.getTime() - start.getTime()) / Math.max(1, bucketCount - 1));
  const buckets = Array.from({ length: bucketCount }, (_, index) => {
    const point = new Date(start.getTime() + bucketMs * index);
    return {
      label: point.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      sales: 0,
      purchases: 0,
      expenses: 0,
      cogs: 0,
    };
  });
  const costs = new Map(products.map((product) => [product.id, Number(product.purchasePrice || 0)]));

  const place = (dateValue, apply) => {
    const time = new Date(dateValue).getTime();
    if (Number.isNaN(time) || time < start.getTime() || time > endLimit.getTime() + 86400000 - 1) return;
    const index = Math.min(buckets.length - 1, Math.max(0, Math.floor((time - start.getTime()) / bucketMs)));
    apply(buckets[index]);
  };

  let salesCount = 0;
  let purchaseCount = 0;
  let expenseCount = 0;

  for (const sale of sales) {
    const total = calcSaleTotals(sale).total;
    const cogs = (sale.items || []).reduce((sum, item) => sum + item.qty * (costs.get(item.productId) || 0), 0);
    let included = false;
    place(sale.date, (bucket) => {
      bucket.sales += total;
      bucket.cogs += cogs;
      included = true;
    });
    if (included) salesCount += 1;
  }
  for (const purchase of purchases) {
    let included = false;
    place(purchase.date, (bucket) => {
      bucket.purchases += Number(purchase.totalCost || 0);
      included = true;
    });
    if (included) purchaseCount += 1;
  }
  for (const expense of expenses) {
    let included = false;
    place(expense.date, (bucket) => {
      bucket.expenses += Number(expense.amount || 0);
      included = true;
    });
    if (included) expenseCount += 1;
  }

  const totals = buckets.reduce(
    (sum, bucket) => ({
      sales: sum.sales + bucket.sales,
      purchases: sum.purchases + bucket.purchases,
      expenses: sum.expenses + bucket.expenses,
      cogs: sum.cogs + bucket.cogs,
    }),
    { sales: 0, purchases: 0, expenses: 0, cogs: 0 }
  );
  totals.salesCount = salesCount;
  totals.purchaseCount = purchaseCount;
  totals.expenseCount = expenseCount;

  return { points: buckets, totals };
}
