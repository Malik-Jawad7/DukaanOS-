/** Methods a shop can record. Subscription checkout does not use this list. */
export const PAYMENT_METHODS = [
  'Cash',
  'Bank Transfer',
  'Debit / Credit Card',
  'Easypaisa',
  'JazzCash',
  'Raast',
  'Other',
];

export const SALE_PAYMENT_METHODS = [
  ...PAYMENT_METHODS.filter((method) => method !== 'Other'),
  'Card',
  'Credit / Net-15',
];
