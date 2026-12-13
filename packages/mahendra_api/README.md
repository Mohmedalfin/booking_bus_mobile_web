# mahendra_api

Paket Dart bersama untuk `apps/customer-mobile` dan `apps/admin-flutter`: klien HTTP,
envelope `{data, meta}`/`{error}`, token Firebase via `TokenProvider`, model, dan format rupiah.

- Klien tidak menetapkan harga, status, atau peran; semua berasal dari respons server.
- Submit/checkout memakai `Idempotency-Key` yang dibuat sekali per niat pengguna (`newIdempotencyKey`).
- Nominal berupa string rupiah bulat (`formatRupiah`), bukan `double`.

```bash
cd packages/mahendra_api && dart pub get && dart analyze && dart test
```
