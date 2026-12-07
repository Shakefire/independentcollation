/// User-facing product identity for Independent Collation.
class Branding {
  static const productName = 'Independent Collation';
}

/// Shared password policy copy (must match backend).
class PasswordCopy {
  static const guidance =
      'Use 4–8 characters. Any mix of letters, numbers or symbols is allowed.';

  static const tooShort = 'Password must be at least 4 characters.';
  static const tooLong = 'Password cannot exceed 8 characters.';
  static const mustDiffer =
      'New password must be different from your current password.';
  static const confirmMismatch =
      'New password and confirmation do not match.';
  static const currentIncorrect = 'Current password is incorrect.';

  static String? validateNewPassword(String password) {
    if (password.length < 4) return tooShort;
    if (password.length > 8) return tooLong;
    return null;
  }
}
