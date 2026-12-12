import 'package:field_app/core/config/app_config.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('development uses the local API when no override is provided', () {
    const config = AppConfig(
      environment: 'development',
      apiBaseUrl: 'http://10.0.2.2:8787',
      publicPortalUrl: 'https://erms-public-web.vercel.app',
    );
    expect(config.apiBaseUrl, 'http://10.0.2.2:8787');
    expect(AppConfig.fromEnvironment().environment, 'development');
    expect(AppConfig.fromEnvironment().apiBaseUrl, 'http://10.0.2.2:8787');
    expect(
      AppConfig.resolve(environment: 'production', configuredUrl: 'https://api.example.com').apiBaseUrl,
      'https://api.example.com',
    );
    expect(
      AppConfig.resolve(environment: 'production', configuredUrl: '').apiBaseUrl,
      'https://erms-api-production.hassankabeer8935.workers.dev',
    );
  });
}
