// server/src/utils/apiHelpers.ts
import { ApiResponse } from '../types';

export const successResponse = <T>(data: T, message?: string): ApiResponse<T> => ({
  success: true,
  data,
  message
});

export const errorResponse = (error: string, details?: any): ApiResponse => ({
  success: false,
  error,
  details
});

export const handleApiError = (error: any, defaultMessage: string = 'Internal server error') => {
  console.error('API Error:', error);
  return errorResponse(defaultMessage);
};

// server/src/utils/helpers.ts
// Add these functions to your existing helpers file

export function buildIsoTravelTime(date: Date, time: string): string {
  const [hours, minutes] = time.split(':').map(Number);
  const travelDate = new Date(date);
  travelDate.setHours(hours, minutes, 0, 0);
  return travelDate.toISOString();
}

export function generateBookingCode(): string {
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let result = 'BK';
  for (let i = 0; i < 6; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}