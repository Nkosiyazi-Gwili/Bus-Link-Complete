export interface User {
  id: string;
  phone_number: string;
  email?: string;
  created_at: string;
  updated_at: string;
}

export interface Bus {
  id: string;
  license_plate: string;
  capacity: number;
  current_driver_id?: string;
  is_active: boolean;
  created_at: string;
}

interface Route {
  id: string;
  name: string;
  start_point: string;
  end_point: string;
  is_active: boolean;
  base_fare: number;
  estimated_duration_minutes: number;
  available_buses: Array<{
    id: string;
    license_plate: string;
    capacity: number;
    available_seats: number;
  }>;
  next_available_time?: string; // optional
}

export interface Booking {
  id: string;
  user_id: string;
  route_id: string;
  bus_id: string;
  booking_code: string;
  qr_code_data?: string;
  booking_time: string;
  travel_time: string;
  status: 'confirmed' | 'completed' | 'cancelled';
  payment_status: 'pending' | 'paid' | 'failed';
  fare_amount: number;
  created_at: string;
  route?: Route;
  bus?: Bus;
  user?: User;
}

export interface BusLocation {
  id: string;
  bus_id: string;
  latitude: number;
  longitude: number;
  timestamp: string;
}

export interface RideCompletion {
  id: string;
  booking_id: string;
  completion_time: string;
  rider_feedback?: number;
  donation_amount: number;
  sensor_passenger_count?: number;
  expected_passenger_count?: number;
  created_at: string;
}

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
  details?: any; // Add details property for validation errors
}

export interface ValidationError {
  field: string;
  message: string;
  value: any;
}

export interface ApiErrorResponse extends ApiResponse {
  error: string;
  details?: ValidationError[];
}

export interface PaginatedResponse<T> extends ApiResponse<T[]> {
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

// Add to server/src/types/index.ts
export interface TrackingData {
  bus_id: string;
  license_plate: string;
  latitude: number;
  longitude: number;
  timestamp: string;
  eta_minutes?: number;
  distance_km?: number;
  bus_status: 'on_way' | 'arriving_soon' | 'at_stop';
}

export interface ETAResponse {
  eta_minutes: number;
  distance_km: string;
  current_location: {
    latitude: number;
    longitude: number;
  };
  bus_status: 'on_way' | 'arriving_soon' | 'at_stop';
  next_stop: string;
}

// server/src/types/payment.ts
export interface PaymentRequest {
  booking_id: string;
  amount: number;
  currency: string;
  payment_method: 'peach' | 'payfast' | 'eft';
  user_id: string;
  user_email?: string;
  user_phone?: string;
}

export interface PaymentResponse {
  success: boolean;
  payment_id?: string;
  payment_url?: string;
  message?: string;
  error?: string;
}

export interface PaymentWebhook {
  payment_id: string;
  booking_id: string;
  status: 'pending' | 'completed' | 'failed' | 'cancelled';
  amount: number;
  gateway: 'peach' | 'payfast' | 'eft';
  metadata?: any;
}

export interface EFTDetails {
  bank_name: string;
  account_number: string;
  branch_code: string;
  reference: string;
  amount: number;
  beneficiary: string;
}