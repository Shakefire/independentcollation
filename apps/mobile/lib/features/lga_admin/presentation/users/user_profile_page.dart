import '../../../../core/network/api_client.dart';
import '../../../../shared/models/auth_session.dart';
import '../../../state_admin/presentation/users/user_profile_page.dart';

class LgaUserProfilePage extends UserProfilePage {
  const LgaUserProfilePage({
    super.key,
    required String userId,
    required ApiClient api,
    required AuthUser authUser,
  }) : super(userId: userId, api: api, authUser: authUser);
}