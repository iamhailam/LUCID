import crypto from 'node:crypto';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { testOwnerClient } from './support/testDb.js';
import { runMigrations } from '../src/db/migrate.js';
import { assertCheckoutLimits, getMembership } from '../src/modules/membership/membership.service.js';
import { createApp } from '../src/app.js';

const tag = () => crypto.randomUUID().replaceAll('-','');
let db;
async function customer(client) {
  const row = (await client.query("INSERT INTO users(email,password_hash,full_name) VALUES($1,'test-fixture-unusable-hash','Membership fixture') RETURNING user_id", [`membership-${tag()}@lucid.test`])).rows[0];
  await client.query("INSERT INTO user_roles(user_id,role_id) SELECT $1,role_id FROM roles WHERE role_code='CUSTOMER'", [row.user_id]);
  return row.user_id;
}
async function order(client,userId,amount,{ status='COMPLETED',paymentStatus='COLLECTED',shipping=0,credit=0,replacement=null }={}) {
  const row = (await client.query(
    `INSERT INTO orders(order_code,user_id,recipient_name,recipient_phone,shipping_address_snapshot,subtotal,shipping_fee,exchange_credit_amount,total_amount,status,delivered_at,replacement_for_order_id)
     VALUES($1,$2,'Test','0900000000','Local test',$3,$4,$5,$3::numeric+$4::numeric-$5::numeric,$6,NOW(),$7) RETURNING order_id`,
    [`MEM-${tag()}`,userId,amount,shipping,credit,status,replacement])).rows[0];
  await client.query("INSERT INTO payments(order_id,amount,status,collected_at) VALUES($1,$2,$3::varchar,CASE WHEN $3::varchar='PENDING' THEN NULL ELSE NOW() END)",[row.order_id,amount+shipping-credit,paymentStatus]);
  return row.order_id;
}
async function withinTest(callback) {
  await db.query('BEGIN');
  try { await callback(db); } finally { await db.query('ROLLBACK'); }
}
async function reaches(client,userId,spend) {
  let accumulated=0;
  for (const step of [10000000,20000000,40000000]) {
    const next=Math.min(step,spend-accumulated);
    if(next>0) { await order(client,userId,next); accumulated+=next; }
  }
}

beforeAll(async () => {
  await runMigrations({ target:'test' });
  db=testOwnerClient(); await db.connect();
});
afterAll(async () => { if(db) await db.end(); });

describe('v1.1 membership financial facts and SQL purchase guards', () => {
  it('initializes a customer and upgrades at exact thresholds, then downgrades for actual merchandise refund', async () => withinTest(async (client) => {
    const userId=await customer(client);
    expect((await getMembership(userId,client)).tier.code).toBe('MEMBER');
    await order(client,userId,10000000);
    expect((await getMembership(userId,client)).tier.code).toBe('SILVER');
    await order(client,userId,20000000);
    expect((await getMembership(userId,client)).tier.code).toBe('GOLD');
    const lastOrder=await order(client,userId,40000000);
    expect((await getMembership(userId,client)).tier.code).toBe('DIAMOND');
    const ret=(await client.query("INSERT INTO returns(return_code,order_id,requested_by,type,reason) VALUES($1,$2,$3,'RETURN','Test refund') RETURNING return_id",[`RET-${tag()}`,lastOrder,userId])).rows[0];
    await client.query("INSERT INTO refunds(return_id,payment_id,merchandise_amount,processed_by) SELECT $1,payment_id,0.01,$2 FROM payments WHERE order_id=$3",[ret.return_id,userId,lastOrder]);
    const result=await getMembership(userId,client);
    expect(result.spending).toBe('69999999.99');
    expect(result.tier.code).toBe('GOLD');
    expect(result.history[0].newTierName).toBe('Vàng');
    expect((await client.query('SELECT tier_id FROM customer_memberships WHERE user_id=$1',[userId])).rows[0].tier_id).toBe(3);
  }));

  it('excludes cancelled, incomplete and unpaid COD, shipping and duplicate exchange credit', async () => withinTest(async (client) => {
    const userId=await customer(client);
    await order(client,userId,5000000,{ status:'CANCELLED' });
    await order(client,userId,5000000,{ status:'DELIVERED' });
    await order(client,userId,5000000,{ paymentStatus:'PENDING' });
    expect((await getMembership(userId,client)).spending).toBe('0.00');
    const original=await order(client,userId,5000000,{ shipping:30000 });
    await order(client,userId,6000000,{ credit:5000000,replacement:original,shipping:30000 });
    expect((await getMembership(userId,client)).spending).toBe('6000000.00');
    expect((await getMembership(userId,client)).nextTier.remainingSpend).toBe('4000000.00');
  }));

  for(const [spend,limit,code] of [[0,30000000,'MEMBER'],[10000000,40000000,'SILVER'],[30000000,50000000,'GOLD'],[70000000,70000000,'DIAMOND']]) {
    it(`accepts exact ${code} final-payment cap and rejects one dong above in SQL`,async () => withinTest(async (client) => {
      const userId=await customer(client); await reaches(client,userId,spend);
      await order(client,userId,limit-30000,{ shipping:30000,status:'PENDING',paymentStatus:'PENDING' });
      await client.query('SAVEPOINT too_high');
      await expect(order(client,userId,limit-29999,{ shipping:30000,status:'PENDING',paymentStatus:'PENDING' })).rejects.toThrow('ORDER_VALUE_LIMIT_EXCEEDED');
      await client.query('ROLLBACK TO SAVEPOINT too_high');
    }));
  }

  for(const [spend,limit] of [[0,30],[10000000,40],[30000000,50],[70000000,60]]) {
    it(`enforces ${limit} distinct cart SKUs, allows existing quantity updates and keeps an oversized cart after downgrade`,async () => withinTest(async (client) => {
      const userId=await customer(client); await reaches(client,userId,spend);
      const cart=(await client.query("INSERT INTO carts(user_id) VALUES($1) RETURNING cart_id",[userId])).rows[0].cart_id;
      const category=(await client.query("INSERT INTO categories(name,slug) VALUES('Test',$1) RETURNING category_id",[`test-${tag()}`])).rows[0].category_id;
      const brand=(await client.query("INSERT INTO brands(name,slug) VALUES('Test',$1) RETURNING brand_id",[`test-${tag()}`])).rows[0].brand_id;
      const product=(await client.query("INSERT INTO products(name,slug,category_id,brand_id,gender) VALUES('Test',$1,$2,$3,'UNISEX') RETURNING product_id",[`test-${tag()}`,category,brand])).rows[0].product_id;
      const size=(await client.query("INSERT INTO sizes(size_code,size_type) VALUES($1,'CLOTHING') RETURNING size_id",[tag().slice(0,12)])).rows[0].size_id;
      const variants=[];
      for(let i=0;i<=limit;i++) {
        const color=(await client.query('INSERT INTO colors(name) VALUES($1) RETURNING color_id',[`Test ${tag()}`])).rows[0].color_id;
        variants.push((await client.query('INSERT INTO product_variants(product_id,color_id,size_id,sku,selling_price) VALUES($1,$2,$3,$4,100) RETURNING variant_id',[product,color,size,`TEST-${tag().toUpperCase()}`])).rows[0].variant_id);
      }
      for(const variantId of variants.slice(0,limit)) await client.query('INSERT INTO cart_items(cart_id,variant_id,quantity) VALUES($1,$2,1)',[cart,variantId]);
      await client.query('UPDATE cart_items SET quantity=5 WHERE cart_id=$1 AND variant_id=$2',[cart,variants[0]]);
      await client.query('SAVEPOINT extra_sku');
      await expect(client.query('INSERT INTO cart_items(cart_id,variant_id,quantity) VALUES($1,$2,1)',[cart,variants[limit]])).rejects.toThrow('CART_SKU_LIMIT_EXCEEDED');
      await client.query('ROLLBACK TO SAVEPOINT extra_sku');
      expect(Number((await client.query('SELECT COUNT(*) FROM cart_items WHERE cart_id=$1',[cart])).rows[0].count)).toBe(limit);
      if(limit>30) {
        // State projection downgrade preserves every cart line; checkout derives
        // current financial tier, and never silently removes a customer's SKUs.
        await client.query('UPDATE customer_memberships SET tier_id=1 WHERE user_id=$1',[userId]);
        await client.query('SAVEPOINT downgraded');
        await expect(client.query('INSERT INTO cart_items(cart_id,variant_id,quantity) VALUES($1,$2,1)',[cart,variants[limit]])).rejects.toThrow('CART_SKU_LIMIT_EXCEEDED');
        await client.query('ROLLBACK TO SAVEPOINT downgraded');
        expect(Number((await client.query('SELECT COUNT(*) FROM cart_items WHERE cart_id=$1',[cart])).rows[0].count)).toBe(limit);
      }
    }));
  }

  it('counts a gift SKU once and includes gifts in checkout limit', () => {
    const membership={ tier:{ name:'Thành viên',cartSkuLimit:30,orderValueLimit:'30000000.00',pendingOrderLimit:5 },pendingCount:0 };
    const items=Array.from({ length:30 },(_,i)=>({ variantId:String(i) }));
    expect(()=>assertCheckoutLimits(membership,{ items,gifts:[{ variantId:'0' }],totalAmount:'30000000.00' })).not.toThrow();
    expect(()=>assertCheckoutLimits(membership,{ items,gifts:[{ variantId:'31' }],totalAmount:'30000000.00' })).toThrow('SKU');
    expect(()=>assertCheckoutLimits(membership,{ items,gifts:[],totalAmount:'30000000.01' })).toThrow('30.000.000');
  });

  it('rejects invalid policy order at deferred SQL constraint validation',async () => withinTest(async(client)=>{
    await client.query('UPDATE membership_tiers SET minimum_spend=80000000 WHERE tier_id=2');
    await expect(client.query('SET CONSTRAINTS trg_membership_policy_integrity IMMEDIATE')).rejects.toThrow('INVALID_MEMBERSHIP_POLICY');
  }));

  it('requires authentication for membership and blocks customer policy modification', async () => {
    const app=createApp();
    expect((await request(app).get('/api/v1/membership/me')).status).toBe(401);
    expect((await request(app).put('/api/v1/admin/membership/tiers').send({tiers:[]})).status).toBe(401);
    const tiers=await request(app).get('/api/v1/membership/tiers');
    expect(tiers.status).toBe(200); expect(tiers.body.data).toHaveLength(4);
  });
});
