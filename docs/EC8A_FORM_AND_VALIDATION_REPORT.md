# EC8A Form and Validation Report

## Issues

1. Congested undifferentiated form layout.
2. Ballot reconciliation shown as soft warning while progression remained allowed.
3. Technical wording exposed to officers.
4. Party rows sourced from fixture four-party list.

## Root causes

- UI packed voter, ballot and party fields without section cards.
- `_warnings` never gated Continue.
- Backend hard rules (`assertVoterStatisticRelationships`) were not mirrored as blocking client checks.
- Parties came from hardcoded store, not contest participation.

## Formula used (client blocking)

Aligned with backend inequality rules, plus explicit reconciliation:

`unused + spoilt + totalValidVotes + rejected == ballotPapersIssued`

This matches the prior mobile soft warning. Backend still does **not** enforce equality (documented in `calculations.ts`); client now blocks progression when it fails, and still enforces accredited ≤ registered, unused/spoilt/rejected ≤ issued, issued ≤ registered, party totals ≤ accredited.

## Fixes implemented

- Section cards: election/PU, voter info, ballot papers, party results, totals.
- Blocking validation dialog: “Check your ballot figures”.
- Continue disabled while blocking errors exist.
- Parties loaded from contest API participation records.

## Status

| Item | Status |
|---|---|
| Structured sections | FIXED, VERIFICATION PENDING |
| Blocking reconciliation | FIXED, VERIFICATION PENDING |
| User-friendly messages | FIXED, VERIFICATION PENDING |
| Party list integrity | FIXED, VERIFICATION PENDING |
