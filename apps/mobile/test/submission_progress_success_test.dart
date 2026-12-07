import 'package:field_app/features/polling_unit_officer/data/polling_unit_officer_store.dart';
import 'package:field_app/features/polling_unit_officer/models/polling_unit_officer_models.dart';
import 'package:field_app/features/polling_unit_officer/presentation/submission_progress_page.dart';
import 'package:flutter_test/flutter_test.dart';

ResultDraft draftWith({
  required OfficerSubmissionStatus status,
  String? serverSubmissionId,
  String? submissionReference,
}) {
  return ResultDraft(
    id: 'd1',
    ownerUserId: 'u1',
    electionId: 'el',
    contest: 'President',
    contestId: 'ct',
    pollingUnitId: 'pu',
    updatedAt: DateTime.utc(2026, 12, 7),
    status: status,
    serverSubmissionId: serverSubmissionId,
    submissionReference: submissionReference,
  );
}

void main() {
  test('evidence-pending and complete count as server-accepted', () {
    expect(
      isServerAcceptedSubmission(
        draftWith(
          status: OfficerSubmissionStatus.resultAcceptedPendingEvidence,
          serverSubmissionId: 's1',
          submissionReference: 'REF-1',
        ),
      ),
      isTrue,
    );
    expect(
      isServerAcceptedSubmission(
        draftWith(status: OfficerSubmissionStatus.complete),
      ),
      isTrue,
    );
    expect(
      isServerAcceptedSubmission(
        draftWith(status: OfficerSubmissionStatus.submitted),
      ),
      isTrue,
    );
  });

  test('draft/failed statuses are not treated as confirmed', () {
    expect(
      isServerAcceptedSubmission(
        draftWith(status: OfficerSubmissionStatus.draft),
      ),
      isFalse,
    );
    expect(
      isServerAcceptedSubmission(
        draftWith(status: OfficerSubmissionStatus.failed),
      ),
      isFalse,
    );
  });

  test('pending sync outcome is distinguished from hard failure', () {
    expect(
      isSubmissionPendingSync(
        draftWith(status: OfficerSubmissionStatus.pendingSync),
        SubmitOutcome.pendingSync,
      ),
      isTrue,
    );
    expect(
      isSubmissionPendingSync(
        draftWith(status: OfficerSubmissionStatus.failed),
        SubmitOutcome.failed,
      ),
      isFalse,
    );
  });
}
