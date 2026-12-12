import 'dart:async';

import 'package:flutter/material.dart';

import 'core/config/app_config.dart';
import 'core/network/api_client.dart';
import 'core/storage/session_repository.dart';
import 'core/sync/sync_service.dart';
import 'core/theme/app_theme.dart';
import 'features/auth/auth_repository.dart';
import 'features/auth/presentation/login_screen.dart';
import 'features/auth/presentation/splash_screen.dart';
import 'features/home/home_screen.dart';
import 'features/polling_unit_officer/presentation/change_password_page.dart';
import 'features/polling_unit_officer/data/polling_unit_officer_store.dart';
import 'shared/models/auth_session.dart';

class FieldApp extends StatefulWidget {
  const FieldApp({
    super.key,
    required this.config,
    required this.auth,
    required this.sessions,
    required this.api,
  });

  final AppConfig config;
  final AuthRepository auth;
  final SessionRepository sessions;
  final ApiClient api;

  @override
  State<FieldApp> createState() => _FieldAppState();
}

class _FieldAppState extends State<FieldApp> with WidgetsBindingObserver {
  final GlobalKey<NavigatorState> _navigatorKey = GlobalKey<NavigatorState>();
  bool _showSplash = true;
  AuthUser? _user;
  bool _restoring = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _restoreSession();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      SyncService.instance.triggerSync();
      _refreshProfileQuietly();
    }
  }

  Future<void> _restoreSession() async {
    final session = await widget.sessions.read();
    if (!mounted) return;
    if (session == null) {
      setState(() {
        _user = null;
        _restoring = false;
      });
      return;
    }

    // Prefer cached identity immediately, then refresh from /auth/me.
    setState(() {
      _user = session.user;
      _restoring = false;
    });
    _bindOfficerStore(session.user);
    await _refreshProfile(session);
  }

  Future<void> _refreshProfileQuietly() async {
    final session = await widget.sessions.read();
    if (session == null || !mounted) return;
    await _refreshProfile(session);
  }

  Future<void> _refreshProfile(AuthSession session) async {
    try {
      final fresh = await widget.api.currentUser(session.accessToken);
      final updated = session.copyWith(user: fresh);
      await widget.sessions.save(updated);
      if (!mounted) return;
      setState(() => _user = fresh);
      _bindOfficerStore(fresh);
    } catch (_) {
      // Keep cached identity if /me fails; do not invent a fallback profile.
    }
  }

  void _bindOfficerStore(AuthUser user) {
    if (!user.isPollingUnitOfficer) {
      PollingUnitOfficerStore.instance.clearSession();
      return;
    }
    unawaited(
      PollingUnitOfficerStore.instance.bindSession(
        user: user,
        api: widget.api,
      ),
    );
  }

  Future<void> _afterLogin() async {
    final session = await widget.sessions.read();
    if (!mounted || session == null) return;
    setState(() => _user = session.user);
    _bindOfficerStore(session.user);
    await _refreshProfile(session);
  }

  Future<void> _signOut() async {
    // Drop pushed pages (account, notifications, result entry) before the
    // home widget is replaced, or those routes stay above the signed-out screen.
    _navigatorKey.currentState?.popUntil((route) => route.isFirst);
    setState(() => _user = null);
    PollingUnitOfficerStore.instance.clearSession();
    await SyncService.instance.clearUploadTokens();
    await widget.auth.logout();
    if (!mounted) return;
    setState(() => _user = null);
  }

  @override
  Widget build(BuildContext context) {
    final user = _user;
    return MaterialApp(
      navigatorKey: _navigatorKey,
      title: 'Independent Collation',
      debugShowCheckedModeBanner: false,
      theme: buildAppTheme(),
      home: _showSplash
          ? SplashScreen(
              onReady: () => setState(() => _showSplash = false),
            )
          : _restoring
              ? const Scaffold(
                  body: Center(child: CircularProgressIndicator()),
                )
              : user == null
                  ? LoginScreen(
                      auth: widget.auth,
                      onSignedIn: () {
                        _afterLogin();
                      },
                      publicPortalUrl: widget.config.publicPortalUrl,
                    )
                  : user.mustChangePassword
                      ? ChangePasswordPage(
                          user: user,
                          api: widget.api,
                          popOnSuccess: false,
                          onPasswordChanged: _signOut,
                        )
                      : HomeScreen(
                          user: user,
                          onSignOut: _signOut,
                          api: widget.api,
                        ),
    );
  }
}
