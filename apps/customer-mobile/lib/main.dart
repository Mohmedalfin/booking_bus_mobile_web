import 'package:flutter/widgets.dart';

import 'core/firebase/firebase_bootstrap.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  try {
    await initializeFirebase();
    runApp(const BookingBusApp());
  } catch (_) {
    runApp(
      const Center(
        child: Text(
          'Konfigurasi Firebase belum dapat dimuat.',
          textDirection: TextDirection.ltr,
        ),
      ),
    );
  }
}

class BookingBusApp extends StatelessWidget {
  const BookingBusApp({super.key});

  @override
  Widget build(BuildContext context) {
    return const Center(
      child: Text('Booking Bus', textDirection: TextDirection.ltr),
    );
  }
}
