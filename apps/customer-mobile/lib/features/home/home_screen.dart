import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../my_bookings/my_bookings_screen.dart';
import '../profile/profile_screen.dart';
import 'categories_screen.dart';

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
      const CategoriesScreen(),
      MyBookingsScreen(key: ValueKey(_bookingsEpoch)),
      ProfileScreen(profile: widget.profile),
    ];
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            if (_index == 0)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 14),
                child: Text(
                  'Mahendra Booking',
                  style: TextStyle(fontSize: 19, fontWeight: FontWeight.w500),
                ),
              ),
            Expanded(
              child: IndexedStack(index: _index, children: pages),
            ),
          ],
        ),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: (i) => setState(() {
          if (i == 1 && _index != 1) _bookingsEpoch++;
          _index = i;
        }),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.home_outlined),
            selectedIcon: Icon(Icons.home),
            label: 'Beranda',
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
