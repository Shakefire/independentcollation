import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../data/polling_unit_officer_store.dart';

class HelpArticlePage extends StatelessWidget {
  const HelpArticlePage({super.key, required this.articleId});

  final String articleId;

  @override
  Widget build(BuildContext context) {
    final article = PollingUnitOfficerStore.instance.helpArticles
        .where((item) => item.id == articleId)
        .firstOrNull;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('Help Article')),
      body: article == null
          ? const Center(child: Text('Article not found.'))
          : ListView(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 32),
              children: [
                Text(
                  article.title.toUpperCase(),
                  style: const TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  article.body,
                  style: const TextStyle(height: 1.55, fontSize: 15),
                ),
              ],
            ),
    );
  }
}
