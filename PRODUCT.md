# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- Guests search availability, book rooms or dining tables, pay a hotel deposit, and track their reservations.
- Reception and restaurant staff manage arrivals, seating, payments, check-out, and exceptions during daily operations.
- Administrators manage accounts, settings, inventory, and business reporting for one property.

## Product Purpose

A single-property hotel and restaurant reservation and operations tracker. It connects guest self-service booking with the staff work needed to fulfill and account for those reservations. Success means a guest can make and track a valid booking while staff can manage its complete operational and payment history without double-booking physical inventory.

## Positioning

One system follows physical rooms and dining tables from availability and booking through arrival, payment, completion, and any external refund record. Hotel checkout uses a timed room hold and a verified Xendit deposit before confirming a public booking.

## Operating Context

- The launch target is one Philippine property. Prices are displayed in Philippine pesos and dates and times use the Asia/Manila timezone.
- Guests use the public web experience; staff use reception, restaurant, housekeeping, and administrative screens.
- Staff record cash, bank-transfer, or external-card collections against hotel balances. Refunds are completed outside the app and then recorded with an external return reference.
- Printable statements and dining checks are internal supplementary records. The property's authorized POS and tax-invoice process remains separate.

## Capabilities and Constraints

- Hotel booking uses physical-room availability, a reviewed quote, a deposit checkout, and a server-verified payment callback. Stays are limited to 1–30 nights. A checked-in or unreleased room cannot be sold again.
- Dining booking uses table capacity and timed availability; staff manage arrival, seating, and visit completion. Dining checks are non-itemized and do not include menu or kitchen workflows.
- Housekeeping tracks dirty, cleaning, clean, and inspected states. Inspection releases a room for sale or check-in.
- The system tracks reservation status, payments, external refund tickets, guest complaint and feedback tickets, notifications, and bounded reports with CSV export. Customer booking requires a verified email.
- The customer-facing assistant can search live room availability, prepare bookings or cancellations, and report reservation status. Booking or cancellation requires customer review and explicit confirmation; its AI provider must be configured separately.
- There is no multi-property tenancy, channel-manager integration, restaurant floor plan, waitlist, itemized POS, or kitchen workflow.
- This is a prototype. Real inventory, rates, policies, legal operator details, authorized invoicing, settlement reconciliation, backups, and operational checks require validation before public use.

## Evidence on Hand

- [README.md](README.md) documents workflows, roles, constraints, demo setup, and current implementation boundaries.
- [docs/real-world-readiness.md](docs/real-world-readiness.md) distinguishes the school prototype from a live operation and lists launch decisions still needed.
- [frontend/src/App.tsx](frontend/src/App.tsx) shows the public, guest, staff, and admin routes.
- Demo tariffs and accounts are sample data, not an approved property's rates or credentials. The repository does not establish that the pictured or named property is an operating business.

## Product Principles

1. Keep availability tied to actual room and table inventory.
2. Make the guest's price, booking state, and next action clear before payment or cancellation.
3. Preserve an auditable handoff from guest booking to staff operations and financial records.
4. Describe supplementary records and prototype capabilities accurately; do not imply a certified POS, tax invoice, or live-property approval.
