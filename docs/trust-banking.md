# Trust-bank reconciliation

Open **Trust ledger → Trust-bank reconciliation**. A scoped accountant needs explicit `bank.account.create`, `bank.statement.import`, `bank.assign`, `bank.match` and `bank.reconcile` actions for the home's property. The existing finance read grant scopes every bank read. The installation owner approves or cancels unexecuted plans and records distribution debits and returns.

Configure the home's legal entity, then designate each USD trust/operating account with its institution, label and last four digits. Full account/routing details and provider credentials are not collected. Designations are immutable. One designation belongs to one home and its saved legal entity; existing journal ownership never follows a later property-owner change.

Import an actual bank statement using its source reference, custody evidence, period and opening/closing balances. The CSV has exactly these columns:

```text
Transaction ID,Date,Amount,Reference
```

Dates use ISO or US calendar dates. Amounts use signed USD decimals, positive for deposits and negative for withdrawals. Opening plus all rows must equal closing. For a period with no activity, use the header alone and equal opening and closing balances. Replayed identical evidence returns the original. Changed evidence, repeated transactions, overlapping or gapped later periods, and inconsistent opening balances refuse publication. The normalized evidence and newline-normalized CSV digest remain immutable.

Assign every home journal explicitly to its bank account. Match each bank row to exactly one signed cash journal of the same amount and account. Neither attribution nor matching posts another receipt. Unassigned journals and unmatched bank rows prevent reconciliation. The frozen review explains bank closing, ledger cash, outstanding items and each original owner's payable, cash, receivables, reserves, guest advances, taxes and other liabilities. Journal corrections stay linked and require a new review; old reconciliations remain readable.

The native owner may approve an **unexecuted distribution plan** from the latest imported and reconciled statement. Plans deduct other open plans, retained reserves and protected obligations, and refuse use of another owner's cash. Match outstanding bank rows from earlier statements and reconcile later ledger activity before approving. While the reconciliation remains current, an exact repeated approval returns the original plan. Changed amounts or evidence require cancellation before replacement. Cancellation releases the internal plan reservation.

After a payment is made outside Cabin, import the bank statement containing its debit. Open **Owner distribution plans**, select **Match distribution debit** on the approved plan, and confirm the exact row and supporting evidence. The debit must be after the approved reconciliation period and for the exact approved amount on the same trust account. Cabin rechecks the owner's available funds, posts the reduction in trust cash and owner payable, and consumes the plan's reservation.

If the payment is returned, import the bank statement containing the full credit and select **Link return credit** on the paid plan. The credit must be dated after the matched debit and belong to the same account. It posts an exact reversal for the original owner, even after a property transfer. Each bank row can only be matched once. Repeating the same match returns the saved record.

The journals use the bank dates. A closed accounting period, an earlier month superseded by a frozen owner balance, or a legacy frozen month requires separate review. A same-month ledger close can use its existing supplement workflow. A subsequent close includes the new movement and links a return to the statement containing the debit. Previously approved CSV and PDF files remain frozen.

Cabin records bank evidence for payments made externally. Initiating ACH still requires selected licensed-partner approval, authorized funded trust accounts, verified payees and fresh execution authority. Ct approval is pending for the conservative boundary. Restores retain matched payments, bank evidence and frozen reconciliations. An inactive restored approval cannot be used to add a debit.
