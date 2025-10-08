import QRCode from 'qrcode';

export const generateBookingCode = (): string => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let result = '';
  for (let i = 0; i < 6; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

export const generateQRCode = async (data: string): Promise<string> => {
  try {
    return await QRCode.toDataURL(data);
  } catch (error) {
    console.error('QR code generation failed:', error);
    throw new Error('QR code generation failed');
  }
};

export const calculateFare = (distance: number, baseFare: number = 10): number => {
  return Math.max(baseFare, distance * 2);
};