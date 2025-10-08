// server/src/services/paymentService.ts
import axios from 'axios';
import { v4 as uuidv4 } from 'uuid';
import { paymentConfig } from '../config/payment';
import { PaymentRequest, PaymentResponse, EFTDetails } from '../types/payment';
import { pool } from '../config/database';

export class PaymentService {
  
  // Initialize payment with selected gateway
  static async initiatePayment(paymentRequest: PaymentRequest): Promise<PaymentResponse> {
    try {
      console.log('💳 Initiating payment:', paymentRequest);
      
      // Create payment record in database
      const paymentId = uuidv4();
      await this.createPaymentRecord(paymentId, paymentRequest);
      
      switch (paymentRequest.payment_method) {
        case 'peach':
          return await this.initiatePeachPayment(paymentId, paymentRequest);
        case 'payfast':
          return await this.initiatePayFastPayment(paymentId, paymentRequest);
        case 'eft':
          return await this.generateEFTDetails(paymentId, paymentRequest);
        default:
          throw new Error('Unsupported payment method');
      }
    } catch (error) {
      console.error('❌ Payment initiation failed:', error);
      throw error;
    }
  }
  
  // Create payment record in database
  private static async createPaymentRecord(paymentId: string, paymentRequest: PaymentRequest) {
    await pool.query(
      `INSERT INTO payments (
        id, booking_id, amount, currency, payment_method, status, 
        user_id, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        paymentId,
        paymentRequest.booking_id,
        paymentRequest.amount,
        paymentRequest.currency,
        paymentRequest.payment_method,
        'pending',
        paymentRequest.user_id,
        new Date().toISOString()
      ]
    );
  }
  
  // Peach Payments Integration
  private static async initiatePeachPayment(paymentId: string, paymentRequest: PaymentRequest): Promise<PaymentResponse> {
    try {
      const { baseUrl, entityId, authorization } = paymentConfig.peach;
      
      const payload = {
        entityId,
        amount: paymentRequest.amount.toFixed(2),
        currency: paymentRequest.currency,
        paymentType: 'DB',
        merchantTransactionId: paymentId,
        notificationUrl: `${process.env.API_BASE_URL}/api/payments/webhook/peach`,
        customParameters: {
          booking_id: paymentRequest.booking_id,
          user_id: paymentRequest.user_id
        }
      };
      
      const response = await axios.post(`${baseUrl}/v1/checkouts`, payload, {
        headers: {
          'Authorization': `Bearer ${authorization}`,
          'Content-Type': 'application/json'
        }
      });
      
      if (response.data.result.code === '000.200.000') {
        return {
          success: true,
          payment_id: paymentId,
          payment_url: `${baseUrl}/v1/checkouts/${response.data.id}/payment`,
          message: 'Peach Payments checkout created successfully'
        };
      } else {
        throw new Error(`Peach Payments error: ${response.data.result.description}`);
      }
    } catch (error: any) {
      console.error('❌ Peach Payments failed:', error.response?.data || error.message);
      throw new Error('Failed to initialize Peach Payments');
    }
  }
  
  // PayFast Integration
  private static async initiatePayFastPayment(paymentId: string, paymentRequest: PaymentRequest): Promise<PaymentResponse> {
    try {
      const { baseUrl, merchantId, merchantKey } = paymentConfig.payfast;
      
      // Generate signature (simplified - in production, use proper signature generation)
      const signatureData = {
        merchant_id: merchantId,
        merchant_key: merchantKey,
        return_url: `${paymentConfig.returnUrl}?gateway=payfast`,
        cancel_url: paymentConfig.cancelUrl,
        notify_url: `${process.env.API_BASE_URL}/api/payments/webhook/payfast`,
        name_first: 'Customer', // In real app, get from user profile
        email_address: paymentRequest.user_email || 'customer@example.com',
        m_payment_id: paymentId,
        amount: paymentRequest.amount.toFixed(2),
        item_name: `BusLink Booking - ${paymentRequest.booking_id}`,
        item_description: 'Bus ticket booking payment'
      };
      
      // Generate signature (this is simplified - use proper PayFast signature generation)
      const signature = this.generatePayFastSignature(signatureData);
      
      const paymentUrl = `${baseUrl}/eng/process?${new URLSearchParams({
        ...signatureData,
        signature
      } as any).toString()}`;
      
      return {
        success: true,
        payment_id: paymentId,
        payment_url: paymentUrl,
        message: 'PayFast payment initialized successfully'
      };
    } catch (error: any) {
      console.error('❌ PayFast payment failed:', error.message);
      throw new Error('Failed to initialize PayFast payment');
    }
  }
  
  // EFT Payment Details
  private static async generateEFTDetails(paymentId: string, paymentRequest: PaymentRequest): Promise<PaymentResponse> {
    try {
      const { bankName, accountNumber, branchCode, beneficiary, referencePrefix } = paymentConfig.eft;
      
      const eftDetails: EFTDetails = {
        bank_name: bankName,
        account_number: accountNumber,
        branch_code: branchCode,
        reference: `${referencePrefix}${paymentId.substring(0, 8).toUpperCase()}`,
        amount: paymentRequest.amount,
        beneficiary: beneficiary
      };
      
      // Update payment record with EFT details
      await pool.query(
        'UPDATE payments SET metadata = $1 WHERE id = $2',
        [eftDetails, paymentId]
      );
      
      return {
        success: true,
        payment_id: paymentId,
        message: 'EFT payment details generated'
      };
    } catch (error: any) {
      console.error('❌ EFT details generation failed:', error.message);
      throw new Error('Failed to generate EFT payment details');
    }
  }
  
  // Helper method for PayFast signature generation (simplified)
  private static generatePayFastSignature(data: any): string {
    // In production, implement proper PayFast signature generation
    // This is a simplified version for demo purposes
    const values = Object.values(data).join('');
    return Buffer.from(values).toString('base64');
  }
  
  // Verify payment status
  static async verifyPayment(paymentId: string): Promise<any> {
    try {
      const result = await pool.query(
        'SELECT * FROM payments WHERE id = $1',
        [paymentId]
      );
      
      if (result.rows.length === 0) {
        throw new Error('Payment not found');
      }
      
      return result.rows[0];
    } catch (error) {
      console.error('❌ Payment verification failed:', error);
      throw error;
    }
  }
  
  // Update payment status
  static async updatePaymentStatus(paymentId: string, status: string, metadata?: any) {
    try {
      await pool.query(
        'UPDATE payments SET status = $1, metadata = $2, updated_at = $3 WHERE id = $4',
        [status, metadata, new Date().toISOString(), paymentId]
      );
      
      // If payment is successful, update booking status
      if (status === 'completed') {
        const paymentResult = await pool.query(
          'SELECT booking_id FROM payments WHERE id = $1',
          [paymentId]
        );
        
        if (paymentResult.rows.length > 0) {
          await pool.query(
            'UPDATE bookings SET payment_status = $1 WHERE id = $2',
            ['paid', paymentResult.rows[0].booking_id]
          );
        }
      }
    } catch (error) {
      console.error('❌ Payment status update failed:', error);
      throw error;
    }
  }
}