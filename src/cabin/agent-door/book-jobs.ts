import { operations } from '../ledger/commands'
import { journals } from '../ledger/store'
import { need, type Data } from '../model'
import { permitsProperty } from '../permissions/policy'
import { cents, changed, count, day, homeOf, long, month, standard, string, strings, usd, type Desk, type Job } from './job'

const statement = (data: Data, id: string) => { const row = data.statements.find(row => row.id === id); need(row, 'Statement not found', 404); return row }
const delivery = (data: Data, id: string) => data.deliveries.filter(row => row.statementId === id).at(-1)
const journal = async (desk: Desk, id: string) => { const row = (await journals(desk.env.DB)).find(row => row.id === id && permitsProperty(desk.actor, row.propertyId)); need(row, 'Ledger entry not found', 404); return row }
const signed = { type: 'integer' }

export const bookJobs: Job[] = [
  {
    name: 'cabin.ledger.setup', title: 'Set who holds a home’s money', description: 'The legal entity whose trust books this home’s money is kept in. Refunds, ledger entries and a month close need it once per home.',
    classes: ['standard'], clauses: ['CONTROL-002', 'FIN-004'], kind: 'homes',
    properties: { propertyId: string, legalEntity: string }, required: ['propertyId', 'legalEntity'], output: { legalEntity: string },
    plan(args, desk) {
      const home = homeOf(desk.data, args.propertyId), revision = desk.data.ledgerSettings.find(row => row.propertyId === home.id)?.revision
      return { command: 'ledger.configure', input: { ...args, ...(revision ? { revision } : {}) }, classes: standard, home: home.id, items: changed(args) }
    },
    result: row => ({ id: row.propertyId, legalEntity: row.legalEntity }),
  },
  {
    name: 'cabin.ledger.enter', title: 'Enter a ledger line', description: 'Record money that already moved: ' + Object.keys(operations).join(', ') + '. sourceId is the reference of the paper or bank line behind it. The same reference is never counted twice; to change one, correct it and enter it again with a new sourceRevision. Record an owner’s payment with cabin.owner_payments.record.',
    classes: ['standard'], clauses: ['CONTROL-002', 'FIN-004'], kind: 'journals',
    properties: { propertyId: string, bookingId: string, operation: { type: 'string', enum: Object.keys(operations) }, amountCents: cents(1), effectiveDate: day, sourceId: string, sourceRevision: string }, required: ['propertyId', 'bookingId', 'operation', 'amountCents', 'effectiveDate', 'sourceId'], output: {},
    plan(args, desk) { return { command: 'ledger.post', input: { ...args, sourceRevision: args.sourceRevision ?? '1' }, classes: standard, home: homeOf(desk.data, args.propertyId).id, amountCents: args.amountCents, items: changed(args, ['propertyId', 'amountCents']) } },
    result: row => ({ id: row.id }),
  },
  {
    name: 'cabin.ledger.correct', title: 'Correct a ledger line', description: 'Take back one ledger entry with a linked opposite entry; the original stays readable. Enter the right line afterwards.',
    classes: ['standard'], clauses: ['CONTROL-002', 'FIN-004'], kind: 'journals',
    properties: { journalId: string, effectiveDate: day }, required: ['journalId', 'effectiveDate'], output: { corrects: string },
    async plan(args, desk) {
      const row = await journal(desk, args.journalId)
      return { command: 'ledger.reverse', input: { id: row.id, effectiveDate: args.effectiveDate }, classes: standard, home: row.propertyId, amountCents: row.lines.reduce((sum, line) => sum + line.debitCents, 0), items: [`${row.sourceType} ${row.sourceId} of ${row.effectiveDate}`, 'Taken back on ' + args.effectiveDate] }
    },
    result: row => ({ id: row.id, corrects: row.reversalOf }),
  },
  {
    name: 'cabin.payouts.import', title: 'Import payouts', description: 'Without csv, read the paid payouts of the connected Stripe account. With csv, import a report of airbnb, vrbo, booking.com or stripe for one home (propertyId); the last two also need evidenceReference. Lines that fit no single booking come back as unmatched.',
    imports: true, classes: ['standard'], clauses: ['CONTROL-002', 'FIN-004'],
    properties: { source: { type: 'string', enum: ['airbnb', 'vrbo', 'booking.com', 'stripe'] }, propertyId: string, csv: long(900000), evidenceReference: long(500) }, required: [], output: { imported: count(0, 1000000), matched: count(0, 1000000), alreadyKnown: count(0, 1000000), unmatched: { type: 'array', maxItems: 100, items: { type: 'object', properties: { id: string, source: string, reference: { type: 'string' }, date: string, netCents: signed }, required: ['id', 'source', 'reference', 'date', 'netCents'], additionalProperties: false } } },
    plan(args) { return args.csv ? { command: 'payout.import', input: args, classes: standard, home: args.propertyId, items: [`${args.source} report`] } : { command: 'payout.stripe', input: {}, classes: standard, items: ['Stripe payouts'] } },
    result: row => ({ id: 'payouts', imported: row.imported.length, matched: row.matched, alreadyKnown: row.duplicates.length, unmatched: row.imported.filter((line: { match: string }) => line.match !== 'matched').map(({ id, source, reference, date, netCents }: { id: string; source: string; reference: string; date: string; netCents: number }) => ({ id, source, reference, date, netCents })).slice(0, 100) }),
  },
  {
    name: 'cabin.payouts.match', title: 'Match a payout to a booking', description: 'Say which booking an unmatched payout line paid.',
    classes: ['standard'], clauses: ['CONTROL-002', 'FIN-004'], kind: 'payouts',
    properties: { payoutId: string, bookingId: string }, required: ['payoutId', 'bookingId'], output: {},
    plan(args, desk) {
      const booking = desk.data.bookings.find(row => row.id === args.bookingId), line = desk.data.payouts.find(row => row.id === args.payoutId)
      need(booking && line, 'Payout line or booking not found', 404)
      return { command: 'payout.match', input: { id: line.id, bookingId: booking.id }, classes: standard, home: booking.propertyId, items: [`${line.source} ${line.reference}, ${usd(line.netCents)}`] }
    },
    result: row => ({ id: row.id }),
  },
  {
    name: 'cabin.statements.close', title: 'Prepare an owner’s month close', description: 'Build the owner statement of a month from the ledger as a draft. A refusal names the booking or payout line in the way; other homes are not affected. Your commission counts once it is in the ledger (cabin.ledger.enter, operation commission); it is taken on rent and fees, never on lodging tax or damage money. ownerEmail only after a change of owner; adjustmentOf is the approved statement that a later correction supplements. For a statement from payouts alone use cabin.statements.prepare.',
    classes: ['standard'], clauses: ['CONTROL-002', 'FIN-004'], kind: 'statements',
    properties: { propertyId: string, month, ownerEmail: long(254), adjustmentOf: string }, required: ['propertyId', 'month'], output: { netCents: signed, openingCents: signed, movementCents: signed, uncertain: strings },
    plan(args, desk) { return { command: 'statement.close.prepare', input: { propertyId: args.propertyId, month: args.month, ...(args.ownerEmail ? { statementOwnerEmail: args.ownerEmail } : {}), ...(args.adjustmentOf ? { adjustmentOf: args.adjustmentOf } : {}) }, classes: standard, home: homeOf(desk.data, args.propertyId).id, items: changed(args) } },
    result: row => ({ id: row.id, netCents: row.netCents, openingCents: row.close.openingCents, movementCents: row.close.movementCents, uncertain: (row.uncertain ?? []).map((line: { description: string }) => line.description) }),
  },
  {
    name: 'cabin.statements.send', title: 'Approve and send an owner statement', description: 'Freeze a statement draft and email the owner. For a statement that is already approved, send the email again.',
    classes: ['external', 'commitment'], clauses: ['CONTROL-002', 'FIN-004'], kind: 'statements',
    mails: { kind: 'cabin.owner_statement', words: 'Agents may approve owner statements and email them to the owners of your homes.' },
    properties: { statementId: string }, required: ['statementId'], output: { status: string, delivery: string },
    plan(args, desk) {
      const row = statement(desk.data, args.statementId), draft = row.status === 'draft', owed = Math.max(0, row.netCents)
      return { command: draft ? 'statement.approve' : 'statement.deliver', input: draft ? { id: row.id, revision: row.revision } : { id: row.id }, home: row.propertyId, recipients: [row.ownerEmail], payee: row.ownerName, amountCents: owed,
        classes: [{ class: 'external', facts: { measure: 1, counterparty: 'known' } }, { class: 'commitment', facts: { measure: owed, currency: 'USD', counterparty: 'known' } }],
        items: [`${row.month}, ${usd(row.netCents)} due to the owner`, ...(row.uncertain ?? []).map(line => line.description)] }
    },
    result: (_row, desk, args) => ({ id: args.statementId, status: statement(desk.data, args.statementId).status, delivery: delivery(desk.data, args.statementId)?.status ?? 'none' }),
  },
  {
    name: 'cabin.owner_payments.record', title: 'Record a payment to an owner', description: 'The bank transfer for an approved statement has been made: record it with its date and bank reference. amountCents is the statement’s amount unless you paid another one. Cabin moves no money here.',
    classes: ['standard'], clauses: ['CONTROL-002', 'FIN-004'], kind: 'journals',
    properties: { statementId: string, paidOn: day, reference: string, amountCents: cents(1) }, required: ['statementId', 'paidOn', 'reference'], output: { amountCents: cents() },
    plan(args, desk) {
      const row = statement(desk.data, args.statementId), bookingId = row.lines.find(line => line.bookingId)?.bookingId, amountCents = args.amountCents ?? row.netCents
      need(row.status === 'approved', 'Send this statement to its owner before recording its payment.', 409)
      need(amountCents > 0, 'This statement has nothing due to the owner.', 409)
      need(bookingId, 'This statement names no booking. Enter the payment with cabin.ledger.enter, operation distribution, for a booking of this home.', 409)
      return { command: 'ledger.post', input: { operation: 'distribution', propertyId: row.propertyId, bookingId, amountCents, effectiveDate: args.paidOn, sourceId: args.reference, sourceRevision: row.id }, classes: standard, home: row.propertyId, payee: row.ownerName, amountCents, items: [`${row.month} statement`, `Paid on ${args.paidOn}, ${args.reference}`] }
    },
    result: row => ({ id: row.id, amountCents: row.lines.reduce((sum: number, line: { debitCents: number }) => sum + line.debitCents, 0) }),
  },
  {
    name: 'cabin.owner_payments.returned', title: 'Record a returned owner payment', description: 'The bank sent an owner’s payment back: the owner is owed the money again. paymentId is the ID that cabin.owner_payments.record gave. Record the new transfer with its own reference.',
    classes: ['standard'], clauses: ['CONTROL-002', 'FIN-004'], kind: 'journals',
    properties: { paymentId: string, returnedOn: day }, required: ['paymentId', 'returnedOn'], output: { returns: string },
    async plan(args, desk) {
      const row = await journal(desk, args.paymentId)
      need(row.sourceType === 'distribution', 'This ledger entry is not a payment to an owner.', 409)
      return { command: 'ledger.reverse', input: { id: row.id, effectiveDate: args.returnedOn }, classes: standard, home: row.propertyId, amountCents: row.lines.reduce((sum, line) => sum + line.debitCents, 0), items: [`Payment ${row.sourceId} of ${row.effectiveDate}`, 'Returned on ' + args.returnedOn] }
    },
    result: row => ({ id: row.id, returns: row.reversalOf }),
  },
]
