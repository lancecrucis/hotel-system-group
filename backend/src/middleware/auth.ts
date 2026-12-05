import { createHash } from 'node:crypto';
import type { RequestHandler } from 'express';
import { pool } from '../config/database.js';
import { HttpError } from '../shared/utils/http.js';

export type Role = 'customer' | 'hotel_staff' | 'restaurant_staff' | 'admin';

export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
export const authenticate: RequestHandler = (request, _response, next) => {
  const token = request.headers.cookie?.match(/(?:^|;\s*)session=([a-f0-9]{64})(?:;|$)/)?.[1];
  if (!token) {
    next();
    return;
  }
  void pool
    .query(
      `SELECT u.id,u.role,u.first_name,u.last_name,u.email,u.phone_number,u.date_of_birth,u.profile_image,u.email_verified_at,u.is_active
       FROM auth_sessions s
       JOIN users u ON u.id=s.user_id
       WHERE s.token_hash=$1 AND s.expires_at>now() AND u.is_active=true`,
      [tokenHash(token)],
    )
    .then((result) => {
      request.user = result.rows[0];
      next();
    })
    .catch(next);
};

export const isHotelDesk = (role: string | undefined) => role === 'hotel_staff' || role === 'admin';
export const isRestaurantDesk = (role: string | undefined) =>
  role === 'restaurant_staff' || role === 'admin';
export const isStaffRole = (role: string | undefined) => !!role && role !== 'customer';

export const requireUser: RequestHandler = (req, _res, next) =>
  next(req.user ? undefined : new HttpError(401, 'Please sign in to continue.'));
export const requireVerifiedCustomer: RequestHandler = (req, _res, next) =>
  next(req.user?.role !== 'customer' || req.user.email_verified_at
    ? undefined
    : new HttpError(403, 'Verify your email before making a reservation.'));
export const requireStaff: RequestHandler = (req, _res, next) =>
  next(isStaffRole(req.user?.role) ? undefined : new HttpError(403, 'Staff access required.'));
export const requireHotelStaff: RequestHandler = (req, _res, next) =>
  next(isHotelDesk(req.user?.role) ? undefined : new HttpError(403, 'Hotel desk access required.'));
export const requireRestaurantStaff: RequestHandler = (req, _res, next) =>
  next(
    isRestaurantDesk(req.user?.role)
      ? undefined
      : new HttpError(403, 'Restaurant desk access required.'),
  );
export const requireAdmin: RequestHandler = (req, _res, next) =>
  next(req.user?.role === 'admin' ? undefined : new HttpError(403, 'Administrator access required.'));
