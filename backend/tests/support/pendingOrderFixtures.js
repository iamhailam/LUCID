import { testOwnerClient } from './testDb.js';

// Legacy lifecycle suites share the upsert-only demo accounts. Free their pending
// slots through the real cancellation procedure before each independent case;
// never bypass the v1.1 quota or mutate reserved inventory directly.
export async function releaseSeedCustomerPendingSlots() {
  const client=testOwnerClient(); await client.connect();
  try {
    const customers=await client.query("SELECT user_id FROM users WHERE email IN ('customer1@lucid.local','customer2@lucid.local') ORDER BY user_id");
    const admin=(await client.query("SELECT u.user_id FROM users u JOIN user_roles ur USING(user_id) JOIN roles r USING(role_id) WHERE r.role_code='ADMIN' AND u.status='ACTIVE' ORDER BY u.user_id LIMIT 1")).rows[0];
    if(!admin) return;
    for(const customer of customers.rows) {
      await client.query('BEGIN');
      try {
        await client.query("SELECT pg_advisory_xact_lock_shared(hashtext('lucid_membership_policy'))");
        await client.query('SELECT user_id FROM users WHERE user_id=$1 FOR UPDATE',[customer.user_id]);
        await client.query("SELECT set_config('lucid.actor_id',$1,true)",[admin.user_id]);
        const orders=await client.query("SELECT order_id FROM orders WHERE user_id=$1 AND status='PENDING' ORDER BY order_id",[customer.user_id]);
        for(const order of orders.rows) await client.query("CALL sp_cancel_order($1,$2,'Isolate legacy test case pending-order fixtures',false)",[order.order_id,admin.user_id]);
        await client.query('COMMIT');
      } catch(error) { await client.query('ROLLBACK'); throw error; }
    }
  } finally { await client.end(); }
}
