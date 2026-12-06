class AppException implements Exception {
  const AppException({
    required this.code,
    required this.message,
    this.statusCode,
    this.permanent = false,
  });

  final String code;
  final String message;
  final int? statusCode;

  /// When true, sync must not auto-retry (eligibility, conflict, validation).
  final bool permanent;

  bool get isUnauthorized => statusCode == 401 || code == 'UNAUTHORIZED';

  bool get isTransient {
    if (permanent) return false;
    if (code == 'NETWORK') return true;
    final status = statusCode;
    if (status == null) return true;
    return status == 408 || status == 429 || status >= 500;
  }

  @override
  String toString() => message;
}
