/// Shared count phrasing so every role uses the same singular and plural.
String countLabel(int count, String singular, String plural) {
  final noun = count == 1 ? singular : plural;
  return '$count $noun';
}
