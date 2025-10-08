// server/src/services/smsService.ts
import axios from 'axios';

export class SmsService {
  private apiKey: string;
  private apiSecret: string;
  private provider: string;

  constructor() {
    this.apiKey = process.env.SMS_API_KEY || '';
    this.apiSecret = process.env.SMS_API_SECRET || '';
    this.provider = process.env.SMS_PROVIDER || 'africas_talking';
  }

  async sendSms(to: string, message: string) {
    try {
      switch (this.provider) {
        case 'africas_talking':
          return await this.sendViaAfricasTalking(to, message);
        case 'twilio':
          return await this.sendViaTwilio(to, message);
        default:
          console.log(`SMS to ${to}: ${message}`);
          return { success: true, message: 'SMS logged (no provider configured)' };
      }
    } catch (error) {
      console.error('SMS sending failed:', error);
      throw new Error('Failed to send SMS');
    }
  }

  private async sendViaAfricasTalking(to: string, message: string) {
    // Africa's Talking integration
    const response = await axios.post(
      'https://api.africastalking.com/version1/messaging',
      new URLSearchParams({
        username: process.env.AT_USERNAME || '',
        to: to,
        message: message,
        from: process.env.AT_SENDER_ID || 'BusLink'
      }),
      {
        headers: {
          'ApiKey': this.apiKey,
          'Content-Type': 'application/x-www-form-urlencoded'
        }
      }
    );

    return response.data;
  }

  private async sendViaTwilio(to: string, message: string) {
    // Twilio integration
    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    
    const client = require('twilio')(accountSid, authToken);
    
    const result = await client.messages.create({
      body: message,
      from: process.env.TWILIO_PHONE_NUMBER,
      to: to
    });

    return result;
  }
}

export const smsService = new SmsService();