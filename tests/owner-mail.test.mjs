import assert from 'node:assert/strict'
import test from 'node:test'
import {assertUnverified, issuer, owner, ownerMailFixture, origin} from './owner-mail-support.mjs'

test('a Business owner claim and pending link confer no mail authority until native confirmation', async t => {
  const app = await ownerMailFixture(t,{business:true})
  const claimed = await app.businessClaim()
  assert.equal(claimed.status,303)
  assert.equal((await app.businessClaim()).status,409)
  await app.assertProofCounts(0)
  await assertUnverified(app)
  assert.equal(app.deliveries.length,0)

  assert.equal((await app.post('/auth/magic-link',{email:owner})).status,202)
  assert.equal(app.deliveries.length,1)
  const link = new URL(app.deliveries[0].text.match(/https:\/\/[^\s]+\/auth\/confirm\?token=[A-Za-z0-9_-]+/)[0])
  assert.equal(link.origin,origin)
  const token = link.searchParams.get('token')
  await assertUnverified(app)
  const preview = await app.fetch(link)
  assert.equal(preview.status,200)
  await preview.body?.cancel()
  await app.assertProofCounts(0)

  const confirmed = await app.post('/auth/confirm',{token})
  assert.equal(confirmed.status,303)
  const cookie = confirmed.headers.get('set-cookie').split(';',1)[0]
  assert.equal((await app.post('/auth/confirm',{token})).status,400)
  await app.assertProofCounts(1)
  await app.assertSender()
  assert.equal((await app.post('/auth/email',{email:'new-owner@birchwood.example'},cookie)).status,200)
  await app.assertProofCounts(0)
  await assertUnverified(app)
  // The relay reaches the old address, so its owner is told. It also reaches the
  // address asked for next, so that one counts only once its link is opened.
  assert.equal(app.deliveries.length,3)
  assert.equal((await app.post('/auth/email',{email:owner},cookie)).status,202)
  await assertUnverified(app)
  assert.equal(app.deliveries.length,4)
  assert.equal(await app.db.prepare("SELECT email FROM oa_operators WHERE role='owner'").first('email'),'new-owner@birchwood.example')
})

test('approved dependency callback commits a verified IdP owner session and one-use mail proof', async t => {
  const app = await ownerMailFixture(t)
  const callback = '/.well-known/rer-link/callback'
  const input = {issuer,code:'synthetic-link-code'}
  const unapproved = await app.post(callback,input)
  assert.equal(unapproved.status,403)
  assert.equal((await unapproved.json()).error,'local_owner_proof_required')
  await assertUnverified(app)
  const approval = await app.post('/auth/dependencies/setup',{issuer,token:app.setupToken})
  assert.equal(approval.status,200)
  await assertUnverified(app)
  await app.assertProofCounts(0)
  const linked = await app.post(callback,input)
  const linkResult = await linked.json()
  assert.equal(linked.status,200,linkResult.error)
  assert.deepEqual(linkResult,{linked:true,interface:'oidc-provider@1'})
  const granted = await app.db.prepare(`SELECT count(*) AS n FROM oc_idp_grants g
    JOIN oc_owner_claims c ON g.jti=c.jti AND g.sector_id=c.installation_id
    JOIN oa_sessions s ON s.id=c.session_id
    WHERE c.completed=1 AND s.kind='oidc' AND s.revoked_at IS NULL`).first('n')
  assert.equal(granted,1)
  assert.equal((await app.replayIdpClaim()).status,409)
  const signIn = await app.fetch(origin+'/signin')
  assert.equal(signIn.status,200)
  assert.match(await signIn.text(),/\/auth\/oidc\/auth\/start/)
  await app.assertProofCounts(1)
  await app.assertSender()
  assert.equal(app.deliveries.length,1)
})
