class AppConfig {
  const AppConfig({required this.environment, required this.apiBaseUrl});

  final String environment;
  final String apiBaseUrl;

  factory AppConfig.fromEnvironment() {
    return AppConfig.resolve(
      environment: const String.fromEnvironment('APP_ENV', defaultValue: 'development'),
      configuredUrl: const String.fromEnvironment('API_BASE_URL'),
    );
  }

  factory AppConfig.resolve({required String environment, required String configuredUrl}) {
    if (configuredUrl.isNotEmpty) {
      return AppConfig(environment: environment, apiBaseUrl: configuredUrl);
    }
    if (environment == 'production') {
      throw StateError('API_BASE_URL is required when APP_ENV is production.');
    }
    return const AppConfig(
      environment: 'development',
      apiBaseUrl: 'http://10.0.2.2:8787',
    );
  }
}
