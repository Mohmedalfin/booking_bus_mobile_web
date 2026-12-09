# Domain modules

Satu folder per modul PRD. Customer dan admin memakai service yang sama; jangan membuat service paralel.

| Folder        | Modul | Fase               |
| ------------- | ----- | ------------------ |
| `auth/`       | M01   | PH-02              |
| `customers/`  | M02   | PH-02              |
| `fleet/`      | M03   | PH-03              |
| `catalog/`    | M04   | PH-03              |
| `bookings/`   | M05   | PH-04              |
| `scheduling/` | M06   | PH-04              |
| `payments/`   | M07   | PH-05              |
| `reports/`    | M09   | PH-06              |
| `security/`   | M11   | PH-02, lintas fase |

Isi standar per modul (dibuat saat fitur disetujui): `*.routes.ts` → `*.controller.ts` (HTTP) → `*.service.ts` (use case, auth, Firestore Transaction) → `*.repository.ts` (opsional, path collection domain) + `*.schemas.ts` (Zod).
Nama collection/path final ditetapkan foundation 01. Jangan membuat endpoint placeholder; M08/M10 (P1) hanya setelah approval.
