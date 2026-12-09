# Real-world readiness review

Reviewed 7 December 2026 for a **single Philippine property**. This is a system design and launch checklist, not a legal opinion or a claim that La Illustrada is an operating business.

## Honest assessment

**Current prototype: 7/10 as a school reservation system; 3/10 as a live hotel and restaurant operation.** The foundation is stronger than a typical CRUD demonstration: it has physical room and table inventory, date overlap checks, a timed payment hold, status history, role boundaries, staff operations, housekeeping, refund tickets, and a daily close. The guest journey now shows a server quote and cancellation cutoff before payment. Integration tests exercise PostgreSQL concurrency and payment replay.

The remaining gap is operational, not cosmetic. A normal property management system also handles a certified tax invoice/POS process, eligible guest discounts, actual folio charges, rate plans, OTA/channel inventory, reconciliation to bank settlement, audit retention, backup/restore drills, and trained front desk exceptions. This system has no itemized restaurant POS, kitchen orders, channel manager, multi-property support, or bank settlement import. Call it **a hotel and restaurant reservation and operations tracker**, with a **dining check reference**, rather than a full PMS/POS.

| Area | Present | Launch decision |
| --- | --- | --- |
| Public hotel booking | Quote, deposit checkout, physical inventory hold, delayed-payment refund queue | Stage against live Xendit test channels and verify callbacks |
| Dining booking | Capacity and time overlap, seating and check lifecycle | Define late-arrival, table-turn, and overrun policy with staff |
| Money | Captured payments, external refund references, daily close | Reconcile against provider settlement and bank before live use |
| Invoicing | Internal booking statement and totals, clearly marked as a non-tax document | **Do not use as the property's BIR tax invoice/POS** until reviewed, registered, and implemented for the actual taxpayer |
| Senior/PWD benefit | Hotel desk and dining staff can mirror a POS-verified benefit; public hotel checkout now shows a provisional one-senior discount after a card upload | The upload and arithmetic do not verify identity or produce an authorized tax invoice. Staff must review the card and the actual POS/invoice treatment before live use |
| Privacy | Access control, tracked guest requests, admin response queue, and required production operator/contact/policy settings | Publish a reviewed policy with retention periods and processors, then run a verified fulfillment and breach response process |
| Availability | One-property physical room holds and maintenance periods | Reconcile imported/legacy reservations and all external sales channels before launch |

## Policies that the property must decide and publish

1. Exact check-in/out times, early arrival and late departure charges, no-show grace, late cancellation cutoff, one-night retention, and when the balance is due. Store the accepted policy version with each booking.
2. Dining duration by party size, late arrival grace, table release, deposits if any, walk-in priority, and who may close a check. A booking is not a kitchen order.
3. Refund approval authority, turnaround target, provider return method, dispute handling, and a daily queue owner. A staff record of “completed” needs an actual provider or bank return reference.
4. Housekeeping inspection and out-of-order room rules, overstay escalation, emergency room moves, and a paper fallback when the network is down.
5. Personal data retention by record type, access roles, account deletion/rights requests, backup expiry, incident response, and who receives privacy inquiries.

## Philippine compliance work before a public launch

- The [Data Privacy Act](https://privacy.gov.ph/DATA-PRIVACY-ACT/) requires transparency, legitimate purpose, proportionality, and notice of the controller's identity/contact, recipients, storage period, and data subject rights. The [NPC implementing rules](https://privacy.gov.ph/implementing-rules-regulations-data-privacy-act-2012/) address security and breach response. Guests can now submit a tracked request for access, correction, erasure review, or objection. Production startup requires a legal operator name, privacy contact email, and HTTPS policy URL. The operator must verify identity, actually fulfill requests, write the policy's real retention/processor details, and perform a privacy impact assessment.
- [BIR RR 5-2017](https://bir-cdn.bir.gov.ph/BIR/pdf/RR%20No.%205-2017.pdf) covers eligible PWD hotel and restaurant purchases, a 20% discount, VAT exemption, records of name/ID/discount, and no stacking of senior and PWD benefits. [BIR RR 7-2024](https://bir-cdn.bir.gov.ph/BIR/pdf/RR%20No.%207-%202024.pdf) specifies invoice information, including a breakdown for eligible discounts. The application must calculate only the eligible person's share, protect the ID data, and retain the required evidence. Do not approximate this with a blanket booking discount.
- For hotel desk and dining bookings, staff may copy a verified senior or PWD benefit breakdown from the authorized POS into the reservation. The app caps the recorded statutory discount at 20% of the room or check subtotal and records the eligible count and POS reference. The public hotel demo now computes one uploaded senior card's proportional room discount and tax exemption before payment, while marking the image pending staff review. This is not an identity check or independent invoice engine; mixed-benefit parties and live self-service benefit quotes still need a reviewed implementation and an adjustment process if staff rejects a card.
- The [BIR secondary registration page](https://www.bir.gov.ph/secondary-registration) lists authorization paths for accounting, invoice, cash register, and POS systems. An internal `INV-...` identifier is not proof of BIR registration. Have the actual taxpayer and accountant determine the required invoice/POS process. Link this app to an authorized process or implement and register one.
- Verify the property's actual DOT/LGU permits and accreditation category before describing it as licensed or accredited. Keep real permit numbers and renewal dates outside demo seed data until confirmed.

## Price and cost evidence

Room prices in `backend/scripts/seed.ts` are **invented demo tariffs**, currently ranging from ₱3,600 to ₱10,800 for sample categories; they are not market research or an operating property's approved rate card. Before launch, the owner must set rates by room category and date, expected occupancy, competitor set, utilities, wages, housekeeping, breakfast cost, tax status, and desired margin. The guest quote must include the actual approved tax and service settings.

For a transparent payment-cost example, [Xendit's public Philippines pricing](https://www.xendit.co/en/pricing/) displayed on 7 December 2026 lists GCash e-wallet at **3.00% + ₱11** and domestic PHP cards at **3.50% + ₱11** in separate payment-method and processing fees. On a ₱3,000 deposit, those published figures imply ₱101 for GCash or ₱116 for a domestic card **before applicable tax or contract-specific pricing**. The page changes and is not a settlement statement; verify the signed merchant agreement and actual payout report. Do not add these costs to a customer's quote without a reviewed policy.

## Next release gates

1. Implement and test senior/PWD eligible-share and VAT treatment with an accountant; use actual IDs only under a documented privacy workflow.
2. Integrate or register the tax invoice/POS process and verify hotel and restaurant receipts with the property's BIR requirements.
3. Set real inventory, tariffs, policy text, staff identities, privacy contact, permits, retention, and refund service levels.
4. Run live-provider sandbox scenarios, a restored backup, an outage drill, email delivery, and a full desk shift with real staff on staging.
5. Reconcile daily local collections and refunds to Xendit settlement and bank deposits. Release publicly only after the property owner signs those results.
