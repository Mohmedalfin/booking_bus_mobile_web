import 'package:flutter/material.dart';

import '../../core/app_scope.dart';
import '../../core/ui/async_view.dart';

/// Melengkapi profil setelah akun Firebase dibuat (`POST /auth/bootstrap`).
class ProfileSetupScreen extends StatefulWidget {
  const ProfileSetupScreen({
    super.key,
    required this.email,
    required this.onDone,
  });
  final String? email;
  final VoidCallback onDone;

  @override
  State<ProfileSetupScreen> createState() => _ProfileSetupScreenState();
}

class _ProfileSetupScreenState extends State<ProfileSetupScreen> {
  final _form = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _institution = TextEditingController();
  bool _busy = false;

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    _institution.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _busy = true);
    try {
      await AppScope.of(context).api.bootstrap(
        name: _name.text.trim(),
        phone: _phone.text.trim(),
        institution: _institution.text.trim(),
      );
      widget.onDone();
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Lengkapi profil'),
        actions: [
          TextButton(
            onPressed: AppScope.of(context).auth.signOut,
            child: const Text('Keluar'),
          ),
        ],
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Form(
          key: _form,
          child: Column(
            children: [
              if (widget.email != null)
                Align(
                  alignment: Alignment.centerLeft,
                  child: Text(widget.email!),
                ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _name,
                decoration: const InputDecoration(
                  labelText: 'Nama lengkap',
                  border: OutlineInputBorder(),
                ),
                validator: (v) =>
                    (v == null || v.trim().isEmpty) ? 'Nama wajib diisi' : null,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _phone,
                keyboardType: TextInputType.phone,
                decoration: const InputDecoration(
                  labelText: 'Nomor HP',
                  hintText: '08xxxxxxxxxx',
                  border: OutlineInputBorder(),
                ),
                validator: (v) =>
                    (v == null || v.replaceAll(RegExp(r'\D'), '').length < 8)
                    ? 'Nomor HP tidak valid'
                    : null,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _institution,
                decoration: const InputDecoration(
                  labelText: 'Instansi / sekolah (opsional)',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 20),
              SizedBox(
                width: double.infinity,
                child: FilledButton(
                  onPressed: _busy ? null : _save,
                  child: const Text('Simpan'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
