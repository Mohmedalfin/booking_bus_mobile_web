import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';

/// CU-08: profil dan keluar. Peran hanya ditampilkan, tidak dapat diubah dari klien.
class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key, required this.profile});
  final Profile profile;

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text('Profil', style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 12),
        _Field('Nama', profile.name),
        _Field('Email', profile.email),
        _Field('Nomor HP', profile.phone ?? '-'),
        _Field('Instansi', profile.institution ?? '-'),
        const SizedBox(height: 16),
        OutlinedButton.icon(
          onPressed: AppScope.of(context).auth.signOut,
          icon: const Icon(Icons.logout),
          label: const Text('Keluar'),
        ),
      ],
    );
  }
}

class _Field extends StatelessWidget {
  const _Field(this.label, this.value);
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 6),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: Theme.of(context).textTheme.bodySmall),
        Text(value),
      ],
    ),
  );
}
