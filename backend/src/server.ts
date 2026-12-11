import { createApp } from './app.js';
import { pool } from './config/database.js';
import { env } from './config/env.js';
import { expireHolds } from './modules/reservation-tracking/repositories/reservations.js';
import { processEmailOutboxBatch } from './modules/account-management/services/email.js';
import { enqueueDueReservationReminders } from './modules/reservation-tracking/services/reminders.js';
import { startLiveNotifications } from './modules/reservation-tracking/services/live-notifications.js';
import { reconcileOnlinePayments } from './modules/payments/services/verification.js';
import { reconcileCheckoutQrPayments } from './modules/payments/services/checkout-qr.js';
import { applyDueRoomChanges } from './modules/hotel-reservations/services/room-schedule.js';

const expiryTimer = setInterval(() => {
  void expireHolds().catch((error) => console.error('Hold expiry failed:', error.message));
}, 60000);
expiryTimer.unref();

let processingReminders=false;
const reminderTimer=setInterval(()=>{
  if(processingReminders)return;
  processingReminders=true;
  void enqueueDueReservationReminders().catch((error)=>console.error('Reservation reminder worker failed:',error.message))
    .finally(()=>{processingReminders=false;});
},60000);
reminderTimer.unref();

// Settles online payments with Xendit before their holds expire, so a captured payment is
// never released as unpaid when the webhook is late or cannot reach this server.
let reconcilingPayments = false;
const paymentTimer = setInterval(() => {
  if (reconcilingPayments) return;
  reconcilingPayments = true;
  void reconcileOnlinePayments().catch((error) => console.error('Payment reconciliation failed:', error.message))
    // Checkout QR Ph: settle missed webhooks and close expired QR codes at Xendit.
    .then(() => reconcileCheckoutQrPayments()).catch((error) => console.error('QR payment reconciliation failed:', error.message))
    .finally(() => { reconcilingPayments = false; });
}, 30000); // Every 30 s: unpaid 20-minute holds are released promptly once Xendit confirms nonpayment.
paymentTimer.unref();

// Applies scheduled room updates (rate, capacity, amenities, status) once their effective date
// arrives in Manila time. Runs at startup and every minute; database triggers then ping open pages.
let applyingRoomChanges = false;
function runRoomChanges() {
  if (applyingRoomChanges) return;
  applyingRoomChanges = true;
  void applyDueRoomChanges().catch((error) => console.error('Scheduled room updates failed:', error.message))
    .finally(() => { applyingRoomChanges = false; });
}
const roomChangeTimer = setInterval(runRoomChanges, 60000);
roomChangeTimer.unref();
runRoomChanges();

let processingEmails = false;
const emailTimer = setInterval(() => {
  if (processingEmails) return;
  processingEmails = true;
  void processEmailOutboxBatch().catch((error) => console.error('Email delivery worker failed:', error.message))
    .finally(() => { processingEmails = false; });
}, 5000);
emailTimer.unref();

const server = createApp().listen(env.PORT, () => {
  console.log(`API running at http://localhost:${env.PORT}`);
});
const stopLiveNotifications = startLiveNotifications(server);

server.on('error', (error) => {
  console.error('API failed to start:', error.message);
  process.exitCode = 1;
});

function shutdown() {
  stopLiveNotifications();
  clearInterval(expiryTimer);
  clearInterval(reminderTimer);
  clearInterval(emailTimer);
  clearInterval(paymentTimer);
  clearInterval(roomChangeTimer);
  server.close(() => {
    void pool.end().then(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
