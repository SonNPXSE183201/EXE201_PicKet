import assert from "node:assert/strict";

// Gemini receipt reading: monthly allowance per plan (Free 0, Plus 30, Pro 100), counted only
// for scans the API finishes as a purchase document. The retired PaddleOCR queue refuses jobs.
export async function validateBillingOcrQuota(db) {
  const owner = "77777777-7777-4777-8777-777777777771";
  await db.exec("reset role");
  await db.query("insert into auth.users(id,email) values($1,'billing-quota@example.test')", [owner]);
  async function asOwner() {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
    await db.exec("set role authenticated");
  }
  async function asService() { await db.exec("reset role; set role service_role"); }
  const key = async () => (await db.query("select gen_random_uuid() as id")).rows[0].id;
  async function reserve(k) {
    await asOwner();
    return (await db.query("select public.reserve_receipt_ai_scan($1) as r", [k])).rows[0].r;
  }
  async function finish(id, succeeded, counts) {
    await asService();
    return (await db.query("select public.finish_receipt_ai_scan($1,$2,$3,'gemini-3.5-flash-lite',1500,300,$4) as r",
      [id, succeeded, counts, succeeded ? null : "PROVIDER_TIMEOUT"])).rows[0].r;
  }
  async function entitlements() {
    await asOwner();
    return (await db.query("select public.current_entitlements() as data")).rows[0].data;
  }

  await asOwner();
  await assert.rejects(() => db.query("select public.create_ocr_fallback_job('x/ocr/a.jpg',0.2,gen_random_uuid())"), /OCR_FALLBACK_RETIRED/);
  await assert.rejects(() => db.query("select public.finish_receipt_ai_scan(gen_random_uuid(),true,true)"), /permission denied/);
  await assert.rejects(async () => reserve(await key()), /OCR_PLAN_REQUIRED/, "Free reads on the device only");
  let data = await entitlements();
  assert.equal(data.tier, "free"); assert.equal(data.ocr_ai_monthly_limit, 0); assert.equal(data.ocr_ai_remaining, 0);

  for (const [tier, limit] of [["plus", 30], ["pro", 100]]) {
    await db.exec(`reset role;delete from public.receipt_ai_scans where user_id='${owner}';delete from public.play_purchases where user_id='${owner}'`);
    await asService();
    await db.query("select public.record_play_purchase($1,$2,$3,$4,now()+interval '1 day',true)", ["quota-" + tier, owner, `picket_${tier}_monthly`, tier]);
    let first;
    for (let i = 0; i < limit; i++) {
      const k = await key();
      const scan = await reserve(k);
      assert.equal(scan.tier, tier); assert.equal(scan.limit, limit);
      if (i === 0) {
        first = { k, id: scan.id };
        await assert.rejects(() => reserve(k), /OCR_SCAN_FINISHED/);
      }
      await finish(scan.id, true, true);
    }
    data = await entitlements();
    assert.equal(data.ocr_ai_used, limit); assert.equal(data.ocr_ai_remaining, 0);
    assert.equal(data.ocr_fallback_remaining, 0, "Old keys mirror the monthly allowance");
    await assert.rejects(() => reserve(first.k), /OCR_SCAN_FINISHED/);
    await assert.rejects(async () => reserve(await key()), /OCR_QUOTA_EXCEEDED/);

    // A provider failure or a non-receipt gives the scan back; finishing twice changes nothing.
    await db.exec("reset role");
    await db.query("update public.receipt_ai_scans set created_at=now()-interval '40 days' where id=$1", [first.id]);
    const failed = await reserve(await key());
    assert.equal(failed.remaining, 0, "A reservation in flight counts");
    let done = await finish(failed.id, false, true);
    assert.equal(done.counted, false); assert.equal(done.remaining, 1);
    assert.equal((await finish(failed.id, true, true)).status, "failed", "Finishing is idempotent");
    const notReceipt = await reserve(await key());
    done = await finish(notReceipt.id, true, false);
    assert.equal(done.counted, false); assert.equal(done.remaining, 1);

    // A reservation the API never finished stops counting after 2 minutes.
    const stale = await reserve(await key());
    assert.equal(stale.remaining, 0);
    await db.exec("reset role");
    await db.query("update public.receipt_ai_scans set created_at=now()-interval '3 minutes' where id=$1", [stale.id]);
    assert.equal((await entitlements()).ocr_ai_remaining, 1);

    // Scans from an earlier Vietnam month do not count.
    await db.exec("reset role");
    await db.query("update public.receipt_ai_scans set created_at=picket_private.ocr_month_start()-interval '1 second' where user_id=$1 and status='succeeded'", [owner]);
    assert.equal((await entitlements()).ocr_ai_remaining, limit);
  }

  await db.exec("reset role");
  const free = (await db.query("select ocr_fallback_daily_limit as v from public.plan_limits where plan='free'")).rows[0].v;
  assert.equal(free, 0);
  await db.exec(`delete from public.receipt_ai_scans where user_id='${owner}';delete from public.play_purchases where user_id='${owner}'`);
}
