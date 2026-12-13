import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/ui/async_view.dart';
import 'form_helpers.dart';
import 'package_detail_screen.dart';

/// AD-05: kategori dan paket. Tarif per bus diatur pada detail paket.
class CatalogScreen extends StatelessWidget {
  const CatalogScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 2,
      child: Column(
        children: [
          Align(
            alignment: Alignment.centerLeft,
            child: TabBar(
              isScrollable: true,
              tabAlignment: TabAlignment.start,
              tabs: const [
                Tab(text: 'Paket'),
                Tab(text: 'Kategori'),
              ],
            ),
          ),
          const Expanded(
            child: TabBarView(children: [_PackagesTab(), _CategoriesTab()]),
          ),
        ],
      ),
    );
  }
}

class _CategoriesTab extends StatefulWidget {
  const _CategoriesTab();

  @override
  State<_CategoriesTab> createState() => _CategoriesTabState();
}

class _CategoriesTabState extends State<_CategoriesTab> {
  int _generation = 0;

  Future<void> _create() async {
    final created = await showDialog<bool>(
      context: context,
      builder: (_) => const _CategoryDialog(),
    );
    if (created == true) setState(() => _generation++);
  }

  Future<void> _patch(AdminCategory c, Map<String, Object?> changes) async {
    try {
      await AppScope.of(
        context,
      ).api.updateCategory(c.id, expectedVersion: c.version, changes: changes);
      if (mounted) setState(() => _generation++);
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AsyncView<List<AdminCategory>>(
      key: ValueKey(_generation),
      load: AppScope.of(context).api.categories,
      builder: (context, items, reload) => ListView(
        padding: const EdgeInsets.all(24),
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  'Kategori',
                  style: Theme.of(context).textTheme.headlineSmall,
                ),
              ),
              FilledButton.icon(
                onPressed: _create,
                icon: const Icon(Icons.add),
                label: const Text('Tambah kategori'),
              ),
            ],
          ),
          const SizedBox(height: 12),
          if (items.isEmpty) const Text('Belum ada kategori.'),
          for (final c in items)
            Card(
              child: ListTile(
                title: Text(c.name),
                subtitle: Text('${c.slug} · urutan ${c.sortOrder}'),
                trailing: FilterChip(
                  label: Text(c.isPublished ? 'Terbit' : 'Draft'),
                  selected: c.isPublished,
                  onSelected: (v) => _patch(c, {'isPublished': v}),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _CategoryDialog extends StatefulWidget {
  const _CategoryDialog();

  @override
  State<_CategoryDialog> createState() => _CategoryDialogState();
}

class _CategoryDialogState extends State<_CategoryDialog> {
  final _form = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _slug = TextEditingController();
  final _description = TextEditingController();
  bool _busy = false;

  @override
  void dispose() {
    for (final c in [_name, _slug, _description]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _busy = true);
    try {
      await AppScope.of(context).api.createCategory(
        name: _name.text.trim(),
        slug: _slug.text.trim().isEmpty
            ? slugify(_name.text)
            : _slug.text.trim(),
        description: _description.text.trim().isEmpty
            ? null
            : _description.text.trim(),
      );
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        showError(context, e);
        setState(() => _busy = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Tambah kategori'),
      content: SizedBox(
        width: 380,
        child: Form(
          key: _form,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextFormField(
                controller: _name,
                decoration: const InputDecoration(labelText: 'Nama kategori'),
                validator: requiredField,
              ),
              TextFormField(
                controller: _slug,
                decoration: const InputDecoration(
                  labelText: 'Slug (kosong = dari nama)',
                ),
              ),
              TextFormField(
                controller: _description,
                decoration: const InputDecoration(
                  labelText: 'Deskripsi (opsional)',
                ),
                maxLines: 2,
              ),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: _busy ? null : () => Navigator.pop(context),
          child: const Text('Batal'),
        ),
        FilledButton(
          onPressed: _busy ? null : _save,
          child: const Text('Simpan'),
        ),
      ],
    );
  }
}

class _PackagesTab extends StatefulWidget {
  const _PackagesTab();

  @override
  State<_PackagesTab> createState() => _PackagesTabState();
}

class _PackagesTabState extends State<_PackagesTab> {
  int _generation = 0;

  Future<List<AdminPackage>> _load() => AppScope.of(context).api.packages();

  Future<void> _create(List<AdminCategory> categories) async {
    final created = await showDialog<bool>(
      context: context,
      builder: (_) => _PackageDialog(categories: categories),
    );
    if (created == true) setState(() => _generation++);
  }

  Future<void> _open(AdminPackage p) async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => PackageDetailScreen(pkg: p)),
    );
    if (mounted) setState(() => _generation++);
  }

  Future<void> _togglePublish(AdminPackage p, bool value) async {
    try {
      await AppScope.of(context).api.updatePackage(
        p.id,
        expectedVersion: p.version,
        changes: {'isPublished': value},
      );
      if (mounted) setState(() => _generation++);
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).api;
    return AsyncView<(List<AdminPackage>, List<AdminCategory>)>(
      key: ValueKey(_generation),
      load: () async => (await _load(), await api.categories()),
      builder: (context, data, reload) {
        final (packages, categories) = data;
        final categoryName = {for (final c in categories) c.id: c.name};
        return ListView(
          padding: const EdgeInsets.all(24),
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Paket perjalanan',
                    style: Theme.of(context).textTheme.headlineSmall,
                  ),
                ),
                FilledButton.icon(
                  onPressed: categories.isEmpty
                      ? null
                      : () => _create(categories),
                  icon: const Icon(Icons.add),
                  label: const Text('Tambah paket'),
                ),
              ],
            ),
            if (categories.isEmpty)
              const Padding(
                padding: EdgeInsets.only(top: 8),
                child: Text('Buat kategori terlebih dahulu.'),
              ),
            const SizedBox(height: 12),
            if (packages.isEmpty) const Text('Belum ada paket.'),
            for (final p in packages)
              Card(
                child: ListTile(
                  onTap: () => _open(p),
                  title: Text(p.name),
                  subtitle: Text(
                    '${categoryName[p.categoryId] ?? '—'} · ${p.startingDailyRate == null ? 'belum ada tarif aktif' : 'mulai ${formatRupiah(p.startingDailyRate!)}/bus/hari'}',
                  ),
                  trailing: Wrap(
                    spacing: 8,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      FilterChip(
                        label: Text(p.isPublished ? 'Terbit' : 'Draft'),
                        selected: p.isPublished,
                        onSelected: (v) => _togglePublish(p, v),
                      ),
                      const Icon(Icons.chevron_right),
                    ],
                  ),
                ),
              ),
          ],
        );
      },
    );
  }
}

class _PackageDialog extends StatefulWidget {
  const _PackageDialog({required this.categories});
  final List<AdminCategory> categories;

  @override
  State<_PackageDialog> createState() => _PackageDialogState();
}

class _PackageDialogState extends State<_PackageDialog> {
  final _form = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _slug = TextEditingController();
  final _description = TextEditingController();
  final _route = TextEditingController();
  final _inclusions = TextEditingController();
  late String _categoryId = widget.categories.first.id;
  bool _busy = false;

  @override
  void dispose() {
    for (final c in [_name, _slug, _description, _route, _inclusions]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _busy = true);
    try {
      await AppScope.of(context).api.createPackage(
        categoryId: _categoryId,
        name: _name.text.trim(),
        slug: _slug.text.trim().isEmpty
            ? slugify(_name.text)
            : _slug.text.trim(),
        description: _description.text.trim(),
        routeScope: _route.text.trim(),
        inclusions: parseInclusions(_inclusions.text),
      );
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        showError(context, e);
        setState(() => _busy = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Tambah paket'),
      content: SizedBox(
        width: 440,
        child: Form(
          key: _form,
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DropdownButtonFormField<String>(
                  initialValue: _categoryId,
                  decoration: const InputDecoration(labelText: 'Kategori'),
                  items: [
                    for (final c in widget.categories)
                      DropdownMenuItem(value: c.id, child: Text(c.name)),
                  ],
                  onChanged: (v) => setState(() => _categoryId = v!),
                ),
                TextFormField(
                  controller: _name,
                  decoration: const InputDecoration(labelText: 'Nama paket'),
                  validator: requiredField,
                ),
                TextFormField(
                  controller: _slug,
                  decoration: const InputDecoration(
                    labelText: 'Slug (kosong = dari nama)',
                  ),
                ),
                TextFormField(
                  controller: _description,
                  decoration: const InputDecoration(labelText: 'Deskripsi'),
                  maxLines: 3,
                  validator: requiredField,
                ),
                TextFormField(
                  controller: _route,
                  decoration: const InputDecoration(labelText: 'Cakupan rute'),
                  validator: requiredField,
                ),
                TextFormField(
                  controller: _inclusions,
                  decoration: const InputDecoration(
                    labelText: 'Termasuk (pisahkan dengan koma)',
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: _busy ? null : () => Navigator.pop(context),
          child: const Text('Batal'),
        ),
        FilledButton(
          onPressed: _busy ? null : _save,
          child: const Text('Simpan'),
        ),
      ],
    );
  }
}

/// "Driver, BBM, Driver" → ["Driver", "BBM"] (tanpa duplikat, tanpa kosong).
List<String> parseInclusions(String input) {
  final seen = <String>{};
  return [
    for (final part in input.split(','))
      if (part.trim().isNotEmpty && seen.add(part.trim().toLowerCase()))
        part.trim(),
  ];
}
