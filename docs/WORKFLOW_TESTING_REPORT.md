# Independent Collation — workflow testing report

Date: Saturday 12 December 2026, Africa/Lagos (UTC+1).

This exercise added and ran automated business-workflow tests against isolated test databases and test identities. It did not change product behaviour, production data, DNS, infrastructure, or the production APK. It did not deploy anything.

## 1. Workflow test catalogue

| ID | Workflow | Roles | What is checked | Status |
| --- | --- | --- | --- | --- |
| WF-ACCOUNT-01 | Super Admin creates State Admins, then LGA, ward, and polling-unit officers inside their own areas | All five | Same display name, different ids and login ids. Rename keeps id and login id. Creating a user outside the LGA is refused. Moving an officer onto a polling unit in another state is refused and the stored unit does not change. | Passed |
| WF-RESULT-01 | Bad result figures are refused | Polling-unit officer | Accredited voters above registered voters, a missing party, a forged polling-unit id, and a unit outside the election are refused. The submission count does not increase. | Passed |
| WF-LIFECYCLE-01 | Submit, replay, correct, publish, withdraw, notify, deactivate | Officer, ward, super admin, public | Four State A units submit. Same request replayed. Different payload with the same key refused. Ward, LGA, and state totals match the database. Outstanding units are not treated as zero. Ward cannot edit. Peer officer cannot read another result. Public stays hidden until publish, then shows the corrected figures, then hides them after withdrawal. Admin totals stay. Notifications stay with the owner. Deactivating or soft-deleting an officer keeps the historical submitter id and the totals. | Passed |
| WF-ELECTION-01 | Open, close, reopen, delete | Super Admin, officer | A closed election refuses a new result. Reopen allows one. An open election cannot be deleted. A draft election can be deleted and then cannot be loaded. | Passed |
| WF-EXPORT-01 | Health, readiness, account export | Super Admin, state admin | Health and ready answers. State admin cannot export. Super Admin CSV finishes, contains one state's email, omits the other state, and contains no password hash. | Passed |
| WF-COLLATION-02 | National count without listing every unit | Super Admin | Eighty extra units are inserted. National expected units equal the database count and are above 80. The summary has no list of every unit. | Passed |
| WF-PARTY-01 | Inactive party | Super Admin | Deactivating a party blocks it from a new election. The party row remains inactive. | Passed |
| Earlier collation suite | Collation, publication, public drill-down | Super Admin, state admin, officer, public | Totals, outstanding units, delete, national count, state clamp, officer blocked from collation, publish, update, history, drill-down, withdraw. | Passed earlier today |
| Evidence cleanup hook | Cleanup when the scheduled function is called | Background | A finished cleanup run is stored. This does not turn the production schedule on. | Passed earlier today |
| Flutter account switch | Two on-device stores | Two officers | Drafts and the offline queue stay with the account that created them when another account signs in. | Passed earlier today |
| Geography script refusal | Import script with a production target | Operator | `node scripts/import-geography.mjs --remote` stops before reading the national file and prints the refusal. | Passed outside the worker test runner |

The figures used in WF-LIFECYCLE-01, and confirmed against the database inside that test:

| Unit | Registered | Accredited | Valid | Rejected | Cast | Notes |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| PU1 after correction | 10 | 8 | 8 | 0 | 8 | Alpha 5, Beta 3 |
| PU3 | 20 | 5 | 4 | 1 | 5 | Alpha 0, Beta 4 |
| PU4 | 100 | 4 | 4 | 0 | 4 | Alpha 3, Beta 1 |
| PU7 | 0 | 0 | 0 | 0 | 0 | Submitted, adds nothing |
| PU2 and PU5 | — | — | — | — | — | Outstanding. Not added as zero rows. |
| PU6 | — | — | — | — | — | State B. Submission to the State A election is refused. |

State A after the correction: Alpha 8, Beta 8, valid 16, rejected 1, registered 130, accredited 17, cast 17, submitted 4 of 6. The two parties are tied, so the public response does not name a winner. Ward A1a valid votes are 8. LGA A1 valid votes are 16. The second contest (one party, 4 votes, one unit) stays off the public site because it was not published.

## 2. Automated suites

- `backend/tests/workflows/cross-role-result-lifecycle.test.ts` — the new cross-role journey. Seven tests. Last run started 13:48 Africa/Lagos and finished with 7 passed in about 15 seconds of test time (about 20 seconds wall clock).
- `backend/tests/collation-publication-public.test.ts` — collation, publication, and public results. Passed earlier today.
- `backend/tests/evidence-cleanup-schedule.test.ts` — cleanup function when called. Passed earlier today.
- `apps/mobile/test/account_switch_stores_test.dart` — both phone stores together. Passed earlier today.

These tests use the real Worker routes, the real D1 test database, and the real calculation code. External production services were not called.

## 3. Cross-role coverage

| Journey | Super Admin | State admin | LGA admin | Ward supervisor | Polling-unit officer | Public |
| --- | --- | --- | --- | --- | --- | --- |
| Create the next role inside the allowed area | Yes | Yes | Yes | Yes | Refused, as required | — |
| Reach outside the assigned area | — | Refused | Refused | Refused | Refused | — |
| Submit a result | — | — | — | — | Yes | Hidden until publish |
| Read another officer's result | Yes | — | — | Own ward only | Refused | Own published unit only |
| Correct a submitted result | Yes | — | — | Refused | — | Sees the correction only after publish |
| Publish and withdraw | Yes | — | — | — | — | Follows the published state |
| Export accounts | Yes | Refused | — | — | — | — |
| Read the audit log | Yes | — | — | Refused | — | — |

## 4. Cross-application coverage

| Journey | Worker and database | Flutter | Super Admin site | Public site |
| --- | --- | --- | --- | --- |
| Account chain and password change | Executed through the API | Password rules already aligned in the app | Not clicked in a browser | — |
| Result submit, correct, publish, withdraw | Executed. Database totals match the API | Officer draft and offline queue covered by the phone store test | Not clicked in a browser | Public API covered. Browser pages not opened |
| Collation at ward, LGA, state, national | Executed and reconciled to SQL | — | API used by the portal covered | Public drill-down API covered |
| Two accounts on one device | — | Executed | — | — |
| Account export | Executed | — | Not clicked in a browser | — |

The TypeScript API is what these tests call. A full field-by-field comparison against every Dart model was not added in this exercise. Existing phone contract tests remain in `apps/mobile/test`.

## 5. Negative and recovery coverage

Covered and passing:

- Bad accredited-voter figure, missing party, forged polling-unit id, unit outside the election.
- Same submission sent twice returns the original record. A different payload with the same key is refused. A second active result for the same unit is refused.
- Closed election refuses a result. Reopen allows it. Deleting an open election is refused.
- Unpublished and withdrawn results stay off the public API. Admin collation still has the figures.
- Outstanding units are not stored as zero-vote results.
- A zero-vote submitted unit counts as submitted and adds zero.
- Inactive party cannot be added to a new election. Older vote rows stay.
- Deactivated and soft-deleted officers cannot sign in. Their old results keep the original user id.
- One officer cannot read or clear another officer's notifications.
- Ward supervisor cannot correct a result or read the audit log.
- State admin cannot export every account.
- Geography import refuses `--remote` before it reads the national file.

## 6. Database integrity assertions

Inside the passing tests the suite checks stored rows, not only the HTTP status:

- Party vote totals in `result_party_votes` match the API at ward, LGA, and state after a correction.
- Submission status `SUBMITTED` and `CORRECTED` are counted. A deleted result is not.
- `submitted_by_user_id` stays the same after the officer is deactivated or soft-deleted.
- `account_status` becomes deleted on soft delete. The result row remains.
- Reassignment to a polling unit in another state leaves `polling_unit_id` on the original unit.
- Publication history records publish, update, and withdraw.
- Audit contains `result.corrected` for the super admin and is refused for the ward supervisor.
- National expected polling units equal `COUNT(*)` from `geo_polling_units`.
- Export output contains the allowed email and does not contain `password_hash`.
- An inactive party stays `INACTIVE`.

## 7. Test data and fixtures

All records use a `wf-` prefix and are created inside the isolated Worker test database. Nothing was inserted into the live election.

- Two states (North East and North West), three LGAs, four wards, seven polling units, plus eighty extra units for the count test.
- Five roles. Two state admins share the display name Amina Yusuf and have different ids and login ids. Officers can share that display name. One officer is renamed and keeps the same id and login id.
- One state election with two contests and different party lists. A second election is opened, closed, and reopened. A draft election is deleted.
- Parties Alpha, Beta, Gamma, and Delta. Delta is deactivated.
- Password used by the tests is the 8-character test password. Temporary passwords are changed before the subordinate accounts continue. The production super admin password was not used and is not written here.

## 8. Execution results

| Suite | Executed | Passed | Failed | Blocked |
| --- | ---: | ---: | ---: | ---: |
| Cross-role workflow file, 13:48 Africa/Lagos | 7 | 7 | 0 | 0 |
| Collation, publication, public file, earlier today | 5 | 5 | 0 | 0 |
| Evidence cleanup hook, earlier today | 1 | 1 | 0 | 0 |
| Flutter two-store account switch, earlier today | 1 | 1 | 0 | 0 |
| Geography script `--remote`, earlier today | 1 | 1 | 0 | 0 |

The geography script check could not live inside the Worker test runner. That runner cannot read the script file because the project path contains a space. The check was run with Node from the `backend` folder. It exited with code 1 and printed `Refusing remote/production geography import.` The full national file was not loaded.

## 9. Failed-test register

No product test is failing.

The geography file-read attempt inside the Worker runner failed because of the path, not because the script accepted a production import. That assertion was removed from the Worker file after the Node run proved the refusal. It is recorded above as executed outside the runner.

## 10. Defects and regression references

No product defect was found in the workflows that ran.

These are existing limits, not new bugs introduced by this exercise:

- The evidence cleanup function works when it is called. The schedule in `backend/wrangler.toml` is still commented out, so production is not running that cleanup on a timer. It was not turned on.
- Moving an officer to a polling unit in another state while the old state id remains returns validation error 400, and the stored unit does not change. The test expects that current behaviour.
- The server does not require issued ballot papers to equal unused + spoilt + valid + rejected. The tests follow that rule and do not add a new restriction.

No regression test was added for a product bug, because none was found. The new workflow file is the regression suite for the journeys above.

## 11. Uncovered workflow register

Not executed, and not claimed as done:

- Camera, microphone, EC8A photo, declaration video, and killing the app during an upload. These need a physical phone.
- Two phones signed in at the same time, session expiry while a form is open, power loss, and local storage being unavailable.
- Super Admin and Public Results pages in a browser, including mobile layouts and deep links. The public and admin APIs were tested. The websites were not clicked.
- Real R2 failure, a forced database outage, and a forced backend timeout.
- Importing the full geography file, duplicate codes, bad parent rows, renames, and deleting geography that already has results. The script writes generated SQL and local data, so those paths were not run. Only the production refusal was run.
- Loading all 176,846 polling units. The count test uses 80 extra units and checks that the national total comes from `COUNT(*)`.
- Evidence upload abort, retry, and the live queue consumer. Existing evidence tests remain in the repository and were not re-run in this pass. Production queue delivery was not probed.
- A complete TypeScript-to-Dart field comparison.
- Large-scale load, performance timing, and builds. Those belong to later exercises.

## 12. Final result

The automated workflow suite covers the five roles, result figures, collation at every geographic level, publication and withdrawal, notification and audit isolation, account export, health, an inactive party, and the two on-device stores. Every executed workflow checked the stored outcome.

Executed and passed: 7 new workflow tests, plus the earlier collation, publication, cleanup-hook, phone-store, and geography-refusal checks.

Failed: none in the product.

Blocked or reserved: physical device, browser page walks, real R2 and database failures, the full geography import, the full national directory, production queue delivery, and load testing. The cleanup timer stays off.
