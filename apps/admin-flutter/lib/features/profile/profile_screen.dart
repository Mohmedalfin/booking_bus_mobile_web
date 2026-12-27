import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/theme.dart';
import '../../core/ui/widgets.dart';

/// Profil Admin menampilkan identitas akun pengelola dari server.
class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key, required this.profile});
  final Profile profile;

  @override
  Widget build(BuildContext context) {
    final initials = profile.nama
        .trim()
        .split(RegExp(r'\s+'))
        .take(2)
        .map((part) => part.isEmpty ? '' : part[0].toUpperCase())
        .join();
    return PageFrame(
      title: 'Profil Admin',
      child: ListView(
        padding: const EdgeInsets.only(bottom: 24),
        children: [
          Align(
            alignment: Alignment.topLeft,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 1100),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(20),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          CircleAvatar(
                            radius: 28,
                            backgroundColor: AppColors.gold.withValues(
                              alpha: 0.13,
                            ),
                            child: Text(
                              initials,
                              style: const TextStyle(
                                color: AppColors.gold,
                                fontSize: 20,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                          const SizedBox(width: 16),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  profile.nama,
                                  style: const TextStyle(
                                    fontSize: 22,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  profile.email,
                                  style: const TextStyle(
                                    color: AppColors.muted,
                                  ),
                                ),
                                const SizedBox(height: 10),
                                const StatusChip('Administrator'),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(20),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const Text(
                            'Detail akun',
                            style: TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(height: 16),
                          const Divider(),
                          const SizedBox(height: 16),
                          LayoutBuilder(
                            builder: (context, constraints) {
                              final width = constraints.maxWidth >= 640
                                  ? (constraints.maxWidth - 24) / 2
                                  : constraints.maxWidth;
                              return Wrap(
                                spacing: 24,
                                runSpacing: 20,
                                children: [
                                  SizedBox(
                                    width: width,
                                    child: const _ProfileField(
                                      'Peran akses',
                                      'Administrator',
                                    ),
                                  ),
                                  SizedBox(
                                    width: width,
                                    child: _ProfileField(
                                      'Nomor HP',
                                      profile.noHp,
                                    ),
                                  ),
                                  SizedBox(
                                    width: width,
                                    child: _ProfileField(
                                      'Instansi',
                                      profile.instansi,
                                    ),
                                  ),
                                  SizedBox(
                                    width: width,
                                    child: _ProfileField(
                                      'Alamat',
                                      profile.alamat,
                                    ),
                                  ),
                                ],
                              );
                            },
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ProfileField extends StatelessWidget {
  const _ProfileField(this.label, this.value);

  final String label;
  final String? value;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(label, style: const TextStyle(color: AppColors.muted, fontSize: 13)),
      const SizedBox(height: 4),
      Text(value == null || value!.trim().isEmpty ? 'Belum diisi' : value!),
    ],
  );
}
