// server/src/routes/payments.ts
import express from 'express';
import { PaymentService } from '../services/paymentService';
import { successResponse, errorResponse, handleApiError } from '../utils/apiHelpers';
import { PaymentRequest, PaymentResponse } from '../types/payment';

const router = express.Router();

// Initialize payment
router.post('/initiate', async (req, res: express.Response) => {
  try {
    const paymentRequest: PaymentRequest = req.body;
    
    // Validate required fields
    if (!paymentRequest.booking_id || !paymentRequest.amount || !paymentRequest.payment_method) {
      return res.status(400).json(errorResponse('Missing required fields: booking_id, amount, payment_method'));
    }
    
    const paymentResponse: PaymentResponse = await PaymentService.initiatePayment(paymentRequest);
    
    res.json(successResponse(paymentResponse, 'Payment initialized successfully'));
  } catch (error: any) {
    console.error('❌ Payment initiation failed:', error);
    res.status(500).json(handleApiError(error, error.message || 'Failed to initialize payment'));
  }
});

// Verify payment status
router.get('/:paymentId/status', async (req, res: express.Response) => {
  try {
    const { paymentId } = req.params;
    
    const payment = await PaymentService.verifyPayment(paymentId);
    
    res.json(successResponse(payment, 'Payment status retrieved'));
  } catch (error: any) {
    console.error('❌ Payment status check failed:', error);
    res.status(500).json(handleApiError(error, 'Failed to check payment status'));
  }
});

// Peach Payments webhook
router.post('/webhook/peach', async (req, res: express.Response) => {
  try {
    console.log('🔄 Peach Payments webhook received:', req.body);
    
    const { id, paymentType, amount, currency, result } = req.body;
    
    if (result.code === '000.000.000') {
      await PaymentService.updatePaymentStatus(id, 'completed', req.body);
    } else {
      await PaymentService.updatePaymentStatus(id, 'failed', req.body);
    }
    
    res.status(200).send('OK');
  } catch (error) {
    console.error('❌ Peach Payments webhook failed:', error);
    res.status(500).send('Webhook processing failed');
  }
});

// PayFast webhook
router.post('/webhook/payfast', async (req, res: express.Response) => {
  try {
    console.log('🔄 PayFast webhook received:', req.body);
    
    const { m_payment_id, payment_status, amount_gross } = req.body;
    
    if (payment_status === 'COMPLETED') {
      await PaymentService.updatePaymentStatus(m_payment_id, 'completed', req.body);
    } else if (payment_status === 'FAILED' || payment_status === 'CANCELLED') {
      await PaymentService.updatePaymentStatus(m_payment_id, 'failed', req.body);
    }
    
    res.status(200).send('OK');
  } catch (error) {
    console.error('❌ PayFast webhook failed:', error);
    res.status(500).send('Webhook processing failed');
  }
});

// EFT payment confirmation (manual confirmation)
router.post('/eft/confirm', async (req, res: express.Response) => {
  try {
    const { payment_id, reference_number } = req.body;
    
    if (!payment_id || !reference_number) {
      return res.status(400).json(errorResponse('Missing payment_id or reference_number'));
    }
    
    // In real app, this would be verified by admin
    await PaymentService.updatePaymentStatus(payment_id, 'pending_verification', {
      reference_number,
      confirmed_at: new Date().toISOString()
    });
    
    res.json(successResponse(null, 'EFT payment confirmation received. Awaiting verification.'));
  } catch (error: any) {
    console.error('❌ EFT confirmation failed:', error);
    res.status(500).json(handleApiError(error, 'Failed to confirm EFT payment'));
  }
});

export default router;