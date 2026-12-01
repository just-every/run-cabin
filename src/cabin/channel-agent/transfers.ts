import { need, newId, sha, type Context } from '../model'
import { accountIdFor, type ChannelAccount } from './accounts'
import { save } from './store'
import { ACTION, PROFILE, type Action, type Profile } from './types'

export interface ListingTransferReview {
 id:string; revision:string; propertyName:string; channel:Profile['channel'];
 listingId:string; listingUrl:string; fromName:string; toName:string; toAccountId:string;
}

export function sameListing(profile:Profile,id:string,channel:Profile['channel'],listingId:string,listingUrl:string){
 return profile.id!==id&&profile.channel===channel&&(profile.listingId===listingId||profile.listingUrl===listingUrl)
}

export async function listingTransfer(c:Context,name:string,input:Record<string,unknown>,profiles:Profile[],accounts:ChannelAccount[],actions:Action[]){
 const profile=profiles.find(row=>row.id===input.id)
 need(profile,'Channel listing not found',404)
 const home=c.data.properties.find(row=>row.id===profile.propertyId)
 need(home&&profile.listingId,'Choose an existing home and listing with a saved listing ID',409)
 const listingId=profile.listingId, listingUrl=profile.listingUrl
 const from=accounts.find(row=>row.id===accountIdFor(profile))
 const to=accounts.find(row=>row.id===input.toAccountId)
 need(from&&to&&to.id!==from.id&&to.channel===profile.channel&&to.status==='active','Choose another active saved account on the same channel',409)
 need(!profiles.some(row=>sameListing(row,profile.id,profile.channel,listingId,listingUrl)),'This channel listing is already mapped to another home',409)

 const revision=await sha(JSON.stringify([profile.id,profile.generation,home.id,home.name,profile.channel,listingId,listingUrl,
  from.id,from.generation,from.nickname,to.id,to.generation,to.nickname]))
 const review:ListingTransferReview={id:profile.id,revision,propertyName:home.name,channel:profile.channel,listingId,listingUrl,
  fromName:from.nickname,toName:to.nickname,toAccountId:to.id}
 if(name==='channelAgent.transfer.prepare')return {transferReview:review}
 need(input.confirm==='yes'&&input.revision===revision,'Review this exact listing and destination account before moving it',409)

 profile.accountId=to.id
 profile.generation=newId()
 profile.status='disconnected'
 profile.updatedAt=c.now
 profile.transfer={fromAccountId:from.id,at:c.now,reconnectRequired:true}
 delete profile.stateSealed
 delete profile.grantedAt
 delete profile.grantedBy
 delete profile.challenge
 delete profile.accountNickname
 save(c,PROFILE,profile)

 for(const action of actions.filter(row=>row.profileId===profile.id)){
  if(['queued','running','needs_you'].includes(action.status)){
   const mayHaveWritten=action.status!=='queued'&&(action.kind==='close'||action.kind==='open')
   action.status=mayHaveWritten?'uncertain':'cancelled'
   action.detail=mayHaveWritten?'Listing moved to another account. Check any already started change at the channel.':'Listing moved to another account. This work was cancelled.'
   action.completedAt=c.now
   delete action.lease
   delete action.leaseUntil
  }else if(action.accountId&&!action.canUndo)continue
  action.accountId??=from.id
  action.canUndo=false
  save(c,ACTION,action)
 }
 return {id:profile.id,status:profile.status}
}
