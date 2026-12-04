export type KnowledgeChunk = {
  id: string;
  title: string;
  keywords: string[];
  body: string;
};

/** Curated hotel information for the guest (signed-out) assistant. No live tools. */
export const knowledgeBase: KnowledgeChunk[] = [
  {
    id: 'overview',
    title: 'Hotel overview',
    keywords: ['hotel', 'illustrada', 'la illustrada', 'about', 'stay', 'location', 'what is'],
    body: 'LA Illustrada is a hotel and restaurant reservation prototype. Guests can browse rooms, book hotel stays, and book dining tables online. Reception staff manage arrivals, payments, and housekeeping. Prices are shown in Philippine pesos (₱).',
  },
  {
    id: 'checkin',
    title: 'Check-in and check-out',
    keywords: ['check-in', 'checkin', 'check in', 'check-out', 'checkout', 'check out', 'time', 'arrive', 'leave'],
    body: 'Hotel check-in starts at 3:00 PM. Check-out is by 11:00 AM. A room that still has a guest checked in cannot be booked again.',
  },
  {
    id: 'stay-rules',
    title: 'Stay length and guests',
    keywords: ['night', 'nights', 'long', 'guest', 'guests', 'people', 'party', 'how many', 'stay'],
    body: 'Hotel stays are 1 to 30 nights. Guest count for a room booking must be 1 to 6. Final availability is rechecked when a booking is confirmed.',
  },
  {
    id: 'booking-flow',
    title: 'How booking works',
    keywords: ['book', 'booking', 'reserve', 'reservation', 'confirm', 'how to'],
    body: 'Online room bookings are confirmed immediately after the guest reviews the confirmation card and clicks Confirm booking. Confirming a room booking does not require payment. Cancelled and completed bookings cannot be brought back.',
  },
  {
    id: 'payment',
    title: 'Payments',
    keywords: ['pay', 'payment', 'card', 'gcash', 'cash', 'price', 'cost', 'bill'],
    body: 'There is no online payment in this system. No cards, no GCash, no automatic charging. Payments and refunds are staff records for cash, bank transfer, or card terminal only. The app does not move money. Dining bills are not part of this system.',
  },
  {
    id: 'restaurant',
    title: 'Restaurant and dining tables',
    keywords: ['restaurant', 'dining', 'table', 'eat', 'meal', 'seat', 'food'],
    body: 'Tables seat different group sizes and the guest picks from the free tables that fit the party. Every reservation has a start and end time within opening hours, a table is never double-booked, and start times are every 30 minutes. Online dining bookings are confirmed immediately. There is no visual floor plan.',
  },
  {
    id: 'cancellation',
    title: 'Cancellation',
    keywords: ['cancel', 'cancellation', 'refund', 'change'],
    body: 'Customers can cancel their own hotel reservations through the assistant or reservations page when rules allow. A refund only records that money was returned outside the system. Past stays and some statuses cannot be cancelled online; contact reception for those cases.',
  },
  {
    id: 'rooms',
    title: 'Rooms and amenities',
    keywords: ['room', 'rooms', 'wifi', 'breakfast', 'bed', 'suite', 'deluxe', 'amenities', 'type'],
    body: 'Rooms vary by type (for example Deluxe King, Family Suite, Executive Suite) with different capacities, beds, and nightly rates in PHP. Some rooms include breakfast and Wi-Fi. Room photos are URLs, not uploads. Live availability and exact prices for your dates are only shown after you sign in and search rooms.',
  },
  {
    id: 'assistant-scope',
    title: 'What this guest assistant can do',
    keywords: ['help', 'can you', 'assistant', 'chat', 'bot', 'what can'],
    body: 'This guest assistant answers general hotel and dining information only. It cannot search live availability, book, cancel, or check a reservation. Sign in to use the full reservation assistant with those tools.',
  },
  {
    id: 'contact',
    title: 'Getting help',
    keywords: ['contact', 'phone', 'email', 'help', 'support', 'reception', 'front desk'],
    body: 'For account issues, special requests, or anything the online system cannot change, contact hotel reception / front desk. In this prototype, password reset links appear on screen in local development and expire after 15 minutes.',
  },
];

function scoreChunk(chunk: KnowledgeChunk, query: string): number {
  const q = query.toLowerCase();
  const words = q.split(/[^a-z0-9]+/).filter(Boolean);
  let score = 0;
  if (q.includes(chunk.title.toLowerCase())) score += 3;
  for (const keyword of chunk.keywords) {
    if (q.includes(keyword)) score += 2;
  }
  for (const word of words) {
    if (word.length < 3) continue;
    if (chunk.body.toLowerCase().includes(word)) score += 1;
    if (chunk.title.toLowerCase().includes(word)) score += 1;
  }
  return score;
}

/** Simple keyword retrieval — top chunks only (RAG-style, no embeddings). */
export function retrieveKnowledge(query: string, max = 4): KnowledgeChunk[] {
  const ranked = knowledgeBase
    .map((chunk) => ({ chunk, score: scoreChunk(chunk, query) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);
  if (!ranked.length) {
    return knowledgeBase.slice(0, max);
  }
  return ranked.slice(0, max).map((item) => item.chunk);
}

export function formatKnowledgeContext(chunks: KnowledgeChunk[]): string {
  return chunks.map((chunk) => `### ${chunk.title}\n${chunk.body}`).join('\n\n');
}
