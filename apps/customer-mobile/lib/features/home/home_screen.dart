import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../catalog/catalog_screen.dart';
import '../my_bookings/my_bookings_screen.dart';
import '../profile/profile_screen.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, required this.profile});
  final Profile profile;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  int _index = 0;
  // IndexedStack mempertahankan state tab; naikkan epoch agar daftar pesanan dimuat ulang tiap tab dibuka.
  int _bookingsEpoch = 0;

  @override
  Widget build(BuildContext context) {
    final pages = [
      const CatalogScreen(),
      MyBookingsScreen(key: ValueKey(_bookingsEpoch)),
      ProfileScreen(profile: widget.profile),
    ];
    return Scaffold(
      body: SafeArea(
        child: IndexedStack(index: _index, children: pages),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: (i) => setState(() {
          if (i == 1 && _index != 1) _bookingsEpoch++;
          _index = i;
        }),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.directions_bus_outlined),
            selectedIcon: Icon(Icons.directions_bus),
            label: 'Paket',
          ),
          NavigationDestination(
            icon: Icon(Icons.receipt_long_outlined),
            selectedIcon: Icon(Icons.receipt_long),
            label: 'Pesanan',
          ),
          NavigationDestination(
            icon: Icon(Icons.person_outline),
            selectedIcon: Icon(Icons.person),
            label: 'Profil',
          ),
        ],
      ),
    );
  }
}
