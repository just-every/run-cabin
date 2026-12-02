# Trust-bank reconciliation

Open **Trust ledger → Trust-bank reconciliation**. A scoped accountant needs explicit `bank.account.create`, `bank.statement.import`, `bank.assign`, `bank.match` and `bank.reconcile` actions for the home's property. The existing finance read grant scopes every bank read. Only the installation owner can approve or cancel unexecuted distribution plans.

Configure the home's legal entity, then designate each USD trust/operating account with its institution, label and last four digits. Full account/routing details and provider credentials are not collected. Designations are immutable. One designation belongs to one home and its saved legal entity; existing journal ownership never follows a later property-owner change.

Import an actual bank statement using its source reference, custody evidence, period and opening/closing balances. The CSV has exactly these columns:

```text
Transaction ID,Date,Amount,Reference
```

Dates use ISO or US calendar dates; amounts use signed USD decimals, positive for deposits and negative for withdrawals. Opening plus all rows must equal closing. Replayed identical evidence returns the original; changed evidence, repeated transactions, overlapping/gapped later periods and inconsistent opening balances refuse publication. The normalized evidence and newline-normalized CSV digest remain immutable; no original document containing bank credentials is retained.

Assign every home journal explicitly to its bank account. Use **Match exact bank amount** for a bank row with one signed cash journal of the same amount.

For one deposit covering multiple stays or refunds, first import all reservation transaction rows from the provider batch with the same explicit payout ID. Choose the deposit and provider payout batch, then select **Preview payout batch match**. Check the bank transaction reference, signed settlement rows, journal links, total and difference. Approval requires a zero difference and an unreversed, unused journal for every settlement row, assigned to this exact bank account. The whole batch must belong to the account’s home and frozen legal entity. Resolving a conflicting or missing payout ID requires the provider’s transaction-level evidence.

Attribution and matching link existing records without posting another receipt. Unassigned journals and unmatched bank rows prevent reconciliation. Journals paid by a later bank statement stay outstanding for the earlier statement. The frozen review explains bank closing, ledger cash, outstanding items and each original owner's payable, cash, receivables, reserves, guest advances, taxes and other liabilities. Journal corrections stay linked and require a new review. Old reconciliations remain readable.

The native owner may approve an **unexecuted distribution plan** against a reconciled account and owner. Plans deduct other open plans, retained reserves and protected obligations, refuse another owner's cash and require all outstanding bank items to clear. An exact repeated approval returns the original plan; changed amounts/evidence require cancellation before replacement. Later journals, assignments or matches require reconciliation again. Cancellation releases only the internal plan reservation.

No ACH is submitted and no cash/liability distribution posting is invented. Actual movement still needs selected licensed-partner approval, authorized funded trust accounts, verified payees and fresh execution authority. Pending, settled, failed and returned ACH, actual return evidence and corrected owner statements remain FIN-006 gaps. Ct approval is pending for this conservative planning boundary. Restores retain source bank history and frozen reconciliations with distribution plans paused; historical approvals confer no execution authority.
