import { lateQuote } from '../direct/late-charges'
import { need } from '../model'
import { cents, day, flag, long, money, paidStay, standard, string, strings, usd, type Desk, type Job } from './job'

const reason = long(1000), evidence = long(2000)
const heldDeposit = async (desk: Desk, bookingId: string) => {
  const stay = await paidStay(desk, bookingId)
  need(stay.deposit, 'No deposit is held for this booking.', 409)
  return { stay, deposit: stay.deposit }
}
const guest = (stay: { guestName: string; start: string; end: string }) => `${stay.guestName}, ${stay.start} to ${stay.end}`

export const paymentJobs: Job[] = [
  {
    name: 'cabin.refunds.prepare', title: 'Work out a refund', description: 'Save the exact refund plan with taxes and what else changes. No money moves. kind rent returns amountCents of rent before tax, full returns what is left of the payment, settlement returns what a saved cancellation or price change leaves, deposit returns amountCents of money already taken for damage.',
    classes: ['standard'], clauses: ['CONTROL-002', 'PAY-003'], kind: 'payments',
    properties: { bookingId: string, kind: { type: 'string', enum: ['rent', 'full', 'settlement', 'deposit'] }, amountCents: cents(1), reason, evidence }, required: ['bookingId', 'kind', 'reason', 'evidence'],
    output: { refundId: string, totalCents: cents(), rentCents: cents(), feesCents: cents(), taxCents: cents(), depositCents: cents(), effects: strings },
    async plan({ bookingId, ...args }, desk) {
      const stay = await paidStay(desk, bookingId)
      return { command: 'direct.refund.prepare', input: { ...args, id: stay.id }, classes: standard, home: stay.propertyId, items: [guest(stay), args.kind, ...(args.amountCents ? [usd(args.amountCents)] : []), args.reason] }
    },
    async result(row, desk, args) {
      const { rentCents, feesCents, depositCents, totalCents, taxes } = row.amounts
      return { id: (await paidStay(desk, args.bookingId)).id, refundId: row.id, totalCents, rentCents, feesCents, depositCents, taxCents: taxes.reduce((sum: number, tax: { amountCents: number }) => sum + tax.amountCents, 0), effects: row.effects ?? [] }
    },
  },
  {
    name: 'cabin.refunds.issue', title: 'Refund a guest', description: 'Send a prepared refund back to the guest’s card and queue the receipt. Repeating it for the same refund only reads its outcome at Stripe.',
    scope: 'money:write', classes: ['money'], clauses: ['CONTROL-002', 'PAY-003'], kind: 'payments',
    properties: { bookingId: string, refundId: string }, required: ['bookingId', 'refundId'], output: { status: string, totalCents: cents() },
    async plan(args, desk) {
      const stay = await paidStay(desk, args.bookingId), refund = stay.refunds?.find(row => row.id === args.refundId)
      need(refund, 'Refund not found. Prepare it with cabin.refunds.prepare first.', 404)
      return { command: 'direct.refund.approve', input: { id: stay.id, refundId: refund.id, revision: refund.revision, confirm: 'yes' }, classes: money(refund.amounts.totalCents), home: stay.propertyId, payee: stay.guestName, amountCents: refund.amounts.totalCents,
        items: [guest(stay), refund.reason, refund.terms, ...refund.effects ?? []] }
    },
    async result(row, desk, args) { return { id: (await paidStay(desk, args.bookingId)).id, status: row.status, totalCents: row.amounts.totalCents } },
  },
  {
    name: 'cabin.deposits.charge', title: 'Take damage money from a deposit', description: 'Take amountCents of the held deposit for damage and release the rest. This is for damage; charge a late day with cabin.stays.charge_late.',
    scope: 'money:write', classes: ['money'], clauses: ['CONTROL-002', 'PAY-003'], kind: 'payments',
    properties: { bookingId: string, amountCents: cents(1), reason, evidence }, required: ['bookingId', 'amountCents', 'reason', 'evidence'], output: { status: string, takenCents: cents() },
    async plan(args, desk) {
      const { stay, deposit } = await heldDeposit(desk, args.bookingId)
      return { command: 'direct.deposit.capture', input: { id: stay.id, amountCents: args.amountCents, reason: args.reason, evidence: args.evidence }, classes: money(args.amountCents), home: stay.propertyId, payee: stay.guestName, amountCents: args.amountCents, items: [guest(stay), `Held: ${usd(deposit.amountCents)}`, args.reason, args.evidence] }
    },
    result: row => ({ id: row.id, status: row.deposit.status, takenCents: row.deposit.capturedCents ?? 0 }),
  },
  {
    name: 'cabin.deposits.release', title: 'Return a deposit', description: 'Release the whole held deposit to the guest. Cabin also does this by itself some hours after the return when nothing is wrong.',
    scope: 'money:write', classes: ['money'], clauses: ['CONTROL-002', 'PAY-003'], kind: 'payments',
    properties: { bookingId: string }, required: ['bookingId'], output: { status: string },
    async plan(args, desk) {
      const { stay, deposit } = await heldDeposit(desk, args.bookingId)
      return { command: 'direct.deposit.release', input: { id: stay.id }, classes: money(deposit.amountCents), home: stay.propertyId, payee: stay.guestName, amountCents: deposit.amountCents, items: [guest(stay)] }
    },
    result: row => ({ id: row.id, status: row.deposit.status }),
  },
  {
    name: 'cabin.deposits.keep', title: 'Keep a deposit for an open claim', description: 'A damage claim is open: the clock no longer releases the hold. Cabin reports the date on which the card processor ends it, so take the damage money or release it before then.',
    classes: ['standard'], clauses: ['CONTROL-002', 'PAY-003'], kind: 'payments',
    properties: { bookingId: string, reason }, required: ['bookingId', 'reason'], output: { holdEndsAt: string },
    async plan(args, desk) {
      const { stay } = await heldDeposit(desk, args.bookingId)
      return { command: 'direct.deposit.keep', input: { id: stay.id, reason: args.reason }, classes: standard, home: stay.propertyId, items: [guest(stay), args.reason] }
    },
    async result(_row, desk, args) { const { stay, deposit } = await heldDeposit(desk, args.bookingId); return { id: stay.id, ...(deposit.expiresAt ? { holdEndsAt: deposit.expiresAt } : {}) } },
  },
  {
    name: 'cabin.stays.charge_late', title: 'Charge a late day as rent', description: 'A paid booking ran past its end. Charge the saved card rent for the days up to end at the listing’s price for those dates, or the rent you agreed (rentCents, before tax), with the booking’s taxes. The deposit is not touched.',
    scope: 'money:write', classes: ['money'], clauses: ['CONTROL-002', 'PAY-003'], kind: 'payments',
    properties: { bookingId: string, end: day, rentCents: cents(1), reason }, required: ['bookingId', 'end', 'reason'], output: { status: string, rentCents: cents(), taxCents: cents(), totalCents: cents() },
    async plan(args, desk) {
      const stay = await paidStay(desk, args.bookingId), quote = await lateQuote(desk.context, stay, args)
      return { command: 'direct.late.charge', input: { id: stay.id, end: quote.end, rentCents: quote.rentCents, reason: args.reason }, classes: money(quote.totalCents), home: stay.propertyId, payee: 'From ' + stay.guestName, amountCents: quote.totalCents,
        items: [guest(stay), `${quote.start} to ${quote.end}: ${usd(quote.rentCents)} rent, ${usd(quote.totalCents - quote.rentCents)} tax`, args.reason] }
    },
    result(row, _desk, args) { const late = row.lateCharges.find((late: { end: string; status: string }) => late.end === args.end && late.status !== 'failed'); return { id: row.id, status: late.status, rentCents: late.rentCents, taxCents: late.totalCents - late.rentCents, totalCents: late.totalCents } },
  },
  {
    name: 'cabin.stays.record_return', title: 'Record a return', description: 'back true: the guest has left or the item is back, now or at the exact time in at. back false: the planned end has passed and it is not back; say what you know in note. Guest messages and the deposit follow this record instead of the planned date.',
    classes: ['standard'], clauses: ['CONTROL-002', 'MESSAGE-003'], kind: 'stays',
    properties: { bookingId: string, back: flag, at: long(40), note: reason }, required: ['bookingId', 'back'], output: { returnedAt: string },
    plan({ bookingId, back, at, note }, desk) {
      const booking = desk.data.bookings.find(row => row.id === bookingId)
      need(booking, 'Booking not found', 404)
      return { command: back ? 'reservation.returned' : 'reservation.notBack', input: { id: bookingId, ...(back ? { at } : { note }) }, classes: standard, home: booking.propertyId, items: [back ? `Back${at ? ' at ' + at : ''}` : `Not back: ${note ?? ''}`] }
    },
    result: row => ({ id: row.id, ...(row.guestCheckout ? { returnedAt: row.guestCheckout.at } : {}) }),
  },
]
