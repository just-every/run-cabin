import assert from 'node:assert/strict'
import {randomBytes, randomUUID, webcrypto} from 'node:crypto'
import {createRequire} from 'node:module'
import {dirname, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const require = createRequire(import.meta.url)
const rer = resolve(dirname(require.resolve('@runeditrun/rer/modules/operator-auth')), '../..')
const shared = path => import(pathToFileURL(resolve(rer, path)))
const {serveHosted, HOSTED_ORIGIN} = await shared('cli/hosted-output.mjs')
const {hostedRequest, ownerBindings, ownerClaim, ownerKeys} = await shared('cli/hosted-owner.mjs')
const {signJws} = await shared('modules/agent-door/conformance/crypto.mjs')
const {MAIL_PROOF_PATH, MAIL_PROOF_PROTOCOL, mailProofSignature} = await shared('modules/operator-auth/mail-proof.mjs')

export const owner = 'owner@birchwood.example'
export const origin = HOSTED_ORIGIN
export const issuer = 'https://idp.birchwood.example'
const relay = 'https://relay.birchwood.example/api/managed-mail/send'
const messageId = '<cabin-owner-proof@recorder.invalid>'
const setupMode = {mode:'signed', emailField:'OWNER_EMAIL', tokenField:'SETUP_TOKEN'}
const root = process.cwd()

export async function ownerMailFixture(t, {mail = 'rer', business = false} = {}) {
  const setupToken = randomBytes(32).toString('hex')
  const sessionSecret = randomBytes(32).toString('hex')
  const fingerprint = randomBytes(32).toString('hex')
  const versionId = randomUUID()
  const keys = business ? await ownerKeys(root, {}, {email:owner}) : undefined
  const pair = await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify'])
  const kid = 'synthetic-idp', client = 'cabin-synthetic-client', subject = 'cabin-owner'
  const signingKey = {...await webcrypto.subtle.exportKey('jwk',pair.publicKey),kid,alg:'ES256',use:'sig'}
  const deliveries = []
  let idpClaim
  const unexpected = []
  const runtime = await serveHosted(root, {
    bindings:{
      OWNER_EMAIL:owner, SESSION_SECRET:sessionSecret, SETUP_TOKEN:setupToken, INSTALLATION_KEY:randomBytes(32).toString('hex'),
      ...(keys ? ownerBindings(keys,{claim:setupMode,native:{},email:owner}) : {}),
      MAIL_PROVIDER:mail, MAIL_FROM:'stay@birchwood.example', MAIL_API_KEY:'synthetic-recorder',
      MAIL_RELAY_URL:relay, RER_DEPLOY_VERSION:'0.1.7', RER_DEPLOY_FINGERPRINT:fingerprint, RER_VERSION:{id:versionId}
    },
    async outboundService(request) {
      if (request.url === relay && request.method === 'POST') {
        const message = await request.json()
        assert.equal(message.to,owner)
        deliveries.push(message)
        return Response.json({messageId},{status:202})
      }
      if (request.url === issuer + '/keys' && request.method === 'GET') return Response.json({keys:[signingKey]})
      if (request.url === issuer + '/.well-known/openid-configuration' && request.method === 'GET') return Response.json({
        issuer, authorization_endpoint:issuer+'/authorize', token_endpoint:issuer+'/token', jwks_uri:issuer+'/keys',
        response_types_supported:['code'], id_token_signing_alg_values_supported:['ES256'],
        token_endpoint_auth_methods_supported:['private_key_jwt'], rer_interfaces:['oidc-provider@1.0.0']
      })
      if (request.url === issuer + '/.well-known/rer-provider' && request.method === 'GET') return Response.json({
        issuer, interface:'oidc-provider@1', version:1, initiate:issuer+'/link', redeem:issuer+'/redeem', deregister:issuer+'/unlink'
      })
      if (request.url === issuer + '/redeem' && request.method === 'POST') {
        const {client_assertion, callback, interface:contract, origin:audience} = await request.json()
        const {sector_id} = JSON.parse(Buffer.from(client_assertion.split('.')[1],'base64url'))
        assert.ok(sector_id)
        const iat = Math.floor(Date.now()/1000)
        idpClaim = await signJws(pair.privateKey,kid,'JWT',{
          iss:issuer,aud:client,sub:subject,iat,exp:iat+250,jti:randomUUID(),email:owner,email_verified:true,email_verified_at:iat,
          install_owner:{client_id:client,sector_id,subject,email:owner}
        })
        return Response.json({issuer,interface:contract,origin:audience,callback,sector_id,client_id:client,install_owner:idpClaim})
      }
      unexpected.push(new URL(request.url).hostname)
      return new Response(null,{status:599})
    }
  })
  t.after(async () => { await runtime.close(); assert.deepEqual(unexpected,[]) })
  const fetch = hostedRequest(runtime)
  const db = await runtime.database('DB')
  const post = (path, input, cookie, headers = {}) => fetch(new URL(path,origin),{
    method:'POST',redirect:'manual',headers:{origin,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.15',...(cookie ? {cookie} : {}),...headers},
    body:JSON.stringify(input)
  })
  return {
    fetch, post, db, deliveries, setupToken,
    async businessClaim() {
      const {path, claimToken} = await ownerClaim({claim:setupMode,hosted:runtime,keys,email:owner})
      return post(path,{token:claimToken,displayName:'Birchwood Owner'})
    },
    // An answer does not wait for its mail. Wait for the delivery, then count exactly.
    async delivered(count) {
      const until = Date.now()+5_000
      while (deliveries.length < count && Date.now() < until) await new Promise(resolve => setTimeout(resolve,25))
      assert.equal(deliveries.length,count)
    },
    replayIdpClaim: () => post('/auth/owner-claim',{token:idpClaim}),
    async proof() {
      const nonce = randomBytes(32).toString('base64url')
      const expiresAt = Date.now()+45_000
      const signature = await mailProofSignature(sessionSecret,{origin,fingerprint,versionId,nonce,expiresAt})
      return () => post(MAIL_PROOF_PATH,{nonce,expiresAt,signature},null,{'rer-mail-proof':MAIL_PROOF_PROTOCOL})
    },
    async assertProofCounts(count) {
      for (const table of ['oa_owner_mailboxes','oa_local_mail_authority']) {
        assert.equal(await db.prepare('SELECT count(*) AS n FROM '+table).first('n'),count,table)
      }
    },
    async assertSender() {
      const before = deliveries.length
      const proof = await this.proof()
      const response = await proof()
      assert.equal(response.status,200)
      assert.deepEqual(await response.json(),{protocol:MAIL_PROOF_PROTOCOL,versionId,version:'0.1.7',status:'accepted',mode:'rer',providerMessageId:messageId})
      assert.equal(deliveries.length,before+1)
      assert.equal(deliveries.at(-1).subject,'Run Edit Run mail check')
      const replay = await proof()
      assert.equal(replay.status,403)
      assert.equal((await replay.json()).error,'invalid_mail_proof')
      assert.equal(deliveries.length,before+1)
    }
  }
}

export async function assertUnverified(fixture) {
  const before = fixture.deliveries.length
  const proof = await fixture.proof()
  const response = await proof()
  assert.equal(response.status,200)
  assert.equal((await response.json()).status,'unverified')
  assert.equal(fixture.deliveries.length,before)
}
