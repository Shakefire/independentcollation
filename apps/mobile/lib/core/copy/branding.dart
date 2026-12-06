/// User-facing product identity for Independent Collation.
class Branding {
  static const productName = 'Independent Collation';
}

/// Shared password policy copy (must match backend).
class PasswordCopy {
  static const guidance =
      'Use 8–200 characters, including at least one uppercase letter, one lowercase letter and one number.';

  static const tooShort = 'Password must be at least 8 characters.';
  static const tooLong = 'Password cannot exceed 200 characters.';
  static const needUpper = 'Password must include an uppercase letter.';
  static const needLower = 'Password must include a lowercase letter.';
  static const needDigit = 'Password must include a number.';
  static const mustDiffer =
      'New password must be different from your current password.';
  static const confirmMismatch =
      'New password and confirmation do not match.';
  static const currentIncorrect = 'Current password is incorrect.';

  static String? validateNewPassword(String password) {
    if (password.length < 8) return tooShort;
    if (password.length > 200) return tooLong;
    if (!RegExp(r'[A-Z]').hasMatch(password)) return needUpper;
    if (!RegExp(r'[a-z]').hasMatch(password)) return needLower;
    if (!RegExp(r'[0-9]').hasMatch(password)) return needDigit;
    return null;
  }
}
