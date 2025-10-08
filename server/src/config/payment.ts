// server/src/config/payment.ts
import dotenv from 'dotenv';

dotenv.config();

export const paymentConfig = {
  // Peach Payments
  peach: {
    baseUrl: process.env.PEACH_BASE_URL || 'https://test.peachpayments.com',
    entityId: process.env.PEACH_ENTITY_ID || '',
    authorization: process.env.PEACH_AUTHORIZATION || '',
    testMode: process.env.NODE_ENV !== 'production',
  },
  
  // PayFast
  payfast: {
    baseUrl: process.env.PAYFAST_BASE_URL || 'https://sandbox.payfast.co.za',
    merchantId: process.env.PAYFAST_MERCHANT_ID || '',
    merchantKey: process.env.PAYFAST_MERCHANT_KEY || '',
    passPhrase: process.env.PAYFAST_PASS_PHRASE || '',
    testMode: process.env.NODE_ENV !== 'production',
  },
  
  // EFT Banking Details
  eft: {
    bankName: 'Standard Bank',
    accountNumber: '0123456789',
    branchCode: '051001',
    accountType: 'Current Account',
    beneficiary: 'BusLink (Pty) Ltd',
    referencePrefix: 'BUSLINK'
  },
  
  // General
  currency: 'ZAR',
  returnUrl: process.env.PAYMENT_RETURN_URL || 'http://localhost:3001/payment/callback',
  cancelUrl: process.env.PAYMENT_CANCEL_URL || 'http://localhost:3001/payment/cancel',
};