import 'package:flutter/foundation.dart';

class AppConfig {
  const AppConfig({
    required this.environment,
    required this.apiBaseUrl,
    required this.publicPortalUrl,
  });

  final String environment;
  final String apiBaseUrl;
  final String publicPortalUrl;

  factory AppConfig.fromEnvironment() {
    return AppConfig.resolve(
      environment: const String.fromEnvironment('APP_ENV', defaultValue: 'development'),
      configuredUrl: const String.fromEnvironment('API_BASE_URL'),
      publicPortalUrl: const String.fromEnvironment(
        'PUBLIC_PORTAL_URL',
        defaultValue: 'https://erms-public-web.vercel.app',
      ),
    );
  }

  factory AppConfig.resolve({
    required String environment,
    required String configuredUrl,
    String publicPortalUrl = 'https://erms-public-web.vercel.app',
  }) {
    if (configuredUrl.isNotEmpty) {
      return AppConfig(
        environment: environment,
        apiBaseUrl: configuredUrl,
        publicPortalUrl: publicPortalUrl,
      );
    }
    if (environment == 'production' || kReleaseMode) {
      return AppConfig(
        environment: 'production',
        apiBaseUrl: 'https://erms-api-production.hassankabeer8935.workers.dev',
        publicPortalUrl: publicPortalUrl,
      );
    }
    return AppConfig(
      environment: 'development',
      apiBaseUrl: 'http://10.0.2.2:8787',
      publicPortalUrl: publicPortalUrl,
    );
  }
}
