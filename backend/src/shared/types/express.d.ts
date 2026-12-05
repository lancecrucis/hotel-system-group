declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        role: 'customer' | 'hotel_staff' | 'restaurant_staff' | 'admin';
        first_name: string;
        last_name: string;
        email: string;
        phone_number: string;
        date_of_birth: string | null;
        profile_image: string | null;
        email_verified_at?: Date | string | null;
        is_active?: boolean;
      };
    }
  }
}
export {};
