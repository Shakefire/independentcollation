import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';
import '../data/polling_unit_officer_store.dart';
import 'help_article_page.dart';

class HelpCentrePage extends StatelessWidget {
  const HelpCentrePage({super.key});

  @override
  Widget build(BuildContext context) {
    final articles = PollingUnitOfficerStore.instance.helpArticles;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('Help and Support')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 32),
        children: [
          const SectionLabel('HOW TO USE THE APP'),
          const SizedBox(height: 8),
          ...articles.map(
            (article) => ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(article.title),
              trailing: const Icon(Icons.chevron_right),
              onTap: () {
                Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => HelpArticlePage(articleId: article.id),
                  ),
                );
              },
            ),
          ),
          const SizedBox(height: 20),
          const SectionLabel('NEED ASSISTANCE?'),
          const SizedBox(height: 8),
          const Text(
            'Contact your assigned administrator.',
            style: TextStyle(color: AppColors.textMuted, height: 1.45),
          ),
          const SizedBox(height: 16),
          const Text(
            'Support contact details are provided by your administrator configuration. No contact number or email is invented by this app.',
            style: TextStyle(color: AppColors.textMuted, height: 1.45),
          ),
        ],
      ),
    );
  }
}
