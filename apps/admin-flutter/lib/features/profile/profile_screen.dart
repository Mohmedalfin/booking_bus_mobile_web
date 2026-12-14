import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/theme.dart';
import '../../core/ui/widgets.dart';

/// Profil Admin: identitas akun pengelola. Peran ditetapkan server (provision), tidak dapat diubah di sini.
class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key, required this.profile});
  final Profile profile;

  @override
  Widget build(BuildContext context) {
    final parts = profile.nama.trim().split(RegExp(r'\s+'));
    final initials = parts
        .take(2)
        .map((p) => p.isEmpty ? '' : p[0].toUpperCase())
        .join();
    return PageFrame(
      title: 'Profil Admin',
      child: ListView(
        children: [
          Align(
            alignment: Alignment.topLeft,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 640),
              child: Column(
                children: [
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Row(
                        children: [
                          CircleAvatar(
                            radius: 36,
                            backgroundColor: const Color(0xFF2B2512),
                            child: Text(
                              initials,
                              style: const TextStyle(
                                color: AppColors.gold,
                                fontSize: 26,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                          const SizedBox(width: 20),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  profile.nama,
                                  style: Theme.of(context).textTheme.titleLarge,
                                ),
                                const Text(
                                  'Administrator',
                                  style: TextStyle(color: AppColors.gold),
                                ),
                                Text(
                                  profile.email,
                                  style: const TextStyle(
                                    color: AppColors.muted,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(20),
                      child: Column(
                        children: [
                          const InfoRow('Peran akses', 'Administrator'),
                          InfoRow('Nomor HP', profile.noHp ?? '-'),
                          InfoRow('Instansi', profile.instansi ?? '-'),
                          InfoRow('Alamat', profile.alamat ?? '-'),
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
