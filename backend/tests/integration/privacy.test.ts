import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createApp } from '../../src/app.js';
import { pool } from '../../src/config/database.js';

test('privacy requests stay private and require an audited admin decision',async context=>{
  const server=createApp().listen(0,'127.0.0.1');await once(server,'listening');
  const base=`http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  const suffix=randomUUID().slice(0,8);const users:string[]=[];
  const request=async(path:string,method='GET',body?:unknown,cookie='')=>{
    const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(cookie?{cookie}:{})},
      body:body===undefined?undefined:JSON.stringify(body)});
    return {status:response.status,body:await response.json().catch(()=>({})),cookie:response.headers.get('set-cookie')?.split(';')[0]??''};
  };
  context.after(async()=>{
    await new Promise<void>((resolve,reject)=>{server.close(error=>error?reject(error):resolve());server.closeAllConnections();});
    await pool.query('DELETE FROM privacy_requests WHERE user_id=ANY($1::uuid[])',[users]);
    await pool.query('DELETE FROM notifications WHERE user_id=ANY($1::uuid[])',[users]);
    await pool.query('DELETE FROM admin_activity_logs WHERE user_id=ANY($1::uuid[])',[users]);
    await pool.query('DELETE FROM email_outbox WHERE recipient LIKE $1',[`privacy-%-${suffix}@example.com`]);
    await pool.query('DELETE FROM email_verification_tokens WHERE user_id=ANY($1::uuid[])',[users]);
    await pool.query('DELETE FROM auth_sessions WHERE user_id=ANY($1::uuid[])',[users]);
    await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])',[users]);
  });
  async function account(label:string){
    const email=`privacy-${label}-${suffix}@example.com`;const password='Privacy123!';
    const registration=await request('/auth/register','POST',{first_name:'Privacy',last_name:label,email,password,
      confirm_password:password,phone_number:'+63 917 123 4567'});
    assert.equal(registration.status,201,JSON.stringify(registration.body));
    const token=new URL(registration.body.verify_link).searchParams.get('token');
    assert.equal((await request('/auth/verify-email?token='+encodeURIComponent(token!))).status,200);
    const login=await request('/auth/login','POST',{email,password});assert.equal(login.status,200);
    users.push(login.body.user.id);return login;
  }
  const guest=await account('guest');const other=await account('other');const admin=await account('admin');
  await pool.query("UPDATE users SET role='admin' WHERE id=$1",[admin.body.user.id]);
  assert.equal((await request('/auth/privacy-requests')).status,401);
  const payload={request_type:'access',details:'Please provide a copy of my reservation and profile data.'};
  const created=await request('/auth/privacy-requests','POST',payload,guest.cookie);
  assert.equal(created.status,201,JSON.stringify(created.body));
  const id=created.body.request.id;
  assert.equal((await request('/auth/privacy-requests','POST',payload,guest.cookie)).status,409);
  assert.equal((await request('/auth/privacy-requests','GET',undefined,other.cookie)).body.requests.length,0);
  assert.equal((await request('/admin/privacy-requests','GET',undefined,guest.cookie)).status,403);
  const queue=await request('/admin/privacy-requests?status=submitted','GET',undefined,admin.cookie);
  assert.equal(queue.status,200);assert.ok(queue.body.requests.some((item:{id:string})=>item.id===id));
  assert.equal((await request('/admin/privacy-requests/'+id,'PATCH',{status:'resolved',response_note:'short'},admin.cookie)).status,400);
  assert.equal((await request('/admin/privacy-requests/'+id,'PATCH',{status:'in_review',response_note:''},admin.cookie)).status,200);
  assert.equal((await request('/admin/privacy-requests/'+id,'PATCH',{status:'resolved',response_note:'Profile and bookings exported securely.'},admin.cookie)).status,200);
  assert.equal((await request('/admin/privacy-requests/'+id,'PATCH',{status:'declined',response_note:'Different reason now.'},admin.cookie)).status,409);
  const history=await request('/auth/privacy-requests','GET',undefined,guest.cookie);
  assert.equal(history.body.requests[0].status,'resolved');
  assert.equal(history.body.requests[0].response_note,'Profile and bookings exported securely.');
  assert.equal((await request('/auth/privacy-requests','POST',payload,guest.cookie)).status,201);
});
