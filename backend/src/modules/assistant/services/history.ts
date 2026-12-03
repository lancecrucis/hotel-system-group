import { pool } from '../../../config/database.js';

export type ChatRole = 'user' | 'assistant';

export type StoredChatMessage = {
  role: ChatRole;
  content: string;
};

const HISTORY_LIMIT = 40;

export async function loadHistory(userId: string, limit = HISTORY_LIMIT): Promise<StoredChatMessage[]> {
  const result = await pool.query(
    `SELECT role, content FROM assistant_chat_messages
     WHERE user_id=$1
     ORDER BY id DESC
     LIMIT $2`,
    [userId, limit],
  );
  return result.rows.reverse().map((row) => ({ role: row.role, content: row.content }));
}

export async function appendMessages(
  userId: string,
  messages: StoredChatMessage[],
): Promise<void> {
  if (!messages.length) return;
  for (const message of messages) {
    if (!message.content?.trim()) continue;
    await pool.query(
      `INSERT INTO assistant_chat_messages(user_id, role, content)
       VALUES($1, $2, $3)`,
      [userId, message.role, message.content],
    );
  }
}

export async function clearHistory(userId: string): Promise<void> {
  await pool.query('DELETE FROM assistant_chat_messages WHERE user_id=$1', [userId]);
}
