# Features (customer mobile)

Satu folder per menu CU di PRD: `auth`, `home`, `profile`, `catalog`, `fleet`, `booking`, `payment`, `my_bookings`.
Tiap fitur memegang `presentation/`, `application/` (state) dan `data/` (DTO + repository API). Data bisnis hanya lewat API; Auth memakai instance dari `core/firebase/firebase_bootstrap.dart`, bukan `FirebaseAuth.instance`.
Dio/Riverpod/go_router (arsitektur §1) dipasang saat fitur pertama disetujui. CU-10/CU-11 P1 setelah approval.
