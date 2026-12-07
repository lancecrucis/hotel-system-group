import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';
import { env } from '../../src/config/env.js';

export function mockCheckout(context: TestContext) {
  const previous = env.XENDIT_SECRET_KEY;
  env.XENDIT_SECRET_KEY = 'test-only';
  const original = globalThis.fetch;
  context.mock.method(globalThis,'fetch',(input: Parameters<typeof fetch>[0], options?: RequestInit) => {
    if(String(input)==='https://api.xendit.co/sessions' && options?.method==='POST') {
      const id=randomUUID();
      return Promise.resolve(Response.json({payment_session_id:id,payment_link_url:'https://checkout.example/'+id,status:'ACTIVE'}));
    }
    if(String(input).startsWith('https://api.xendit.co/')) throw new Error('Unexpected provider call in test');
    return original(input,options);
  });
  context.after(()=>{env.XENDIT_SECRET_KEY=previous;});
}
