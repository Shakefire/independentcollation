import 'dart:math';

/// Exponential backoff with full jitter for transient sync failures.
Duration computeBackoff({
  required int attemptCount,
  Duration base = const Duration(seconds: 2),
  Duration max = const Duration(minutes: 5),
  Random? random,
}) {
  final attempt = attemptCount.clamp(1, 20);
  final expMs = base.inMilliseconds * (1 << (attempt - 1));
  final capped = expMs > max.inMilliseconds ? max.inMilliseconds : expMs;
  final rng = random ?? Random();
  final jittered = rng.nextInt(capped + 1);
  return Duration(milliseconds: jittered);
}
